// Libraries: Node's own alone, since CI runs this file where no package is installed
const { once } = require('events');
const { text } = require('stream/consumers');
const { childStdin, spawn } = require('./spawn');

// The wait. Which packages skip it is npm's to know: the min-release-age-exclude
// list in the project's .npmrc or the person's own ~/.npmrc.
const MIN_AGE_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;

// npm's flags whose value may be the next word, which is then no tool
const VALUE_FLAGS = [
  '--min-release-age', '--before', '--prefix', '--location', '--loglevel', '--workspace',
  '--package', '--call', '--registry', '--cache', '--userconfig',
];
const SHORT_FLAGS = { '-C': '--prefix', '-L': '--location', '-w': '--workspace', '-c': '--call', '-g': '--global' };

// Whether a name is on a list, where * stands for any run of characters but /
function isExempt(name, entries) {
  return entries.some((entry) => {
    const pattern = entry.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*');
    return new RegExp(`^${pattern}$`).test(name);
  });
}

// The flags a command types for npm itself. As npm reads it, the last of a flag
// wins and nothing after -- counts.
function readFlags(args) {
  const typed = {};

  for (let i = 0; i < args.length && args[i] !== '--'; i++) {
    const [word, value] = args[i].split(/=(.*)/s);
    const flag = SHORT_FLAGS[word] || word;

    if (VALUE_FLAGS.includes(flag)) {
      typed[flag] = value ?? args[++i];
    } else if (flag === '--global') {
      typed[flag] = true;
    }
  }

  return typed;
}

// The args npx reads itself: all before its tool's name, the rest is the tool's.
// Its -p is --package, where npm's own takes no value.
function npxArgs(args) {
  let i = 0;

  while (args[i]?.startsWith('-')) {
    i += args[i] === '-p' || VALUE_FLAGS.includes(SHORT_FLAGS[args[i]] || args[i]) ? 2 : 1;
  }

  return args.slice(0, i);
}

// The days a command waits: the age it types, else the 7. A typed date is
// npm's to hold, so npu adds no wait beside it.
function waitDays(args) {
  const typed = readFlags(args);

  if (Date.parse(typed['--before'])) {
    return 0;
  }

  return typed['--min-release-age'] >= 0 ? Number(typed['--min-release-age']) : MIN_AGE_DAYS;
}

// Whether an npm version is 11.<minor> or newer: 11.10 is the first to hold an
// age, 11.17 the first to read a min-release-age-exclude list
function isSince(version, minor) {
  const [major, own] = version.split('.').map(Number);
  return major > 11 || (major === 11 && own >= minor);
}

// The environment that makes one npm version hold the wait
function ageEnv({ version, args, now = Date.now() }) {
  const days = waitDays(args);

  if (days === 0) {
    return { env: {}, note: null };
  }

  return {
    env: isSince(version, 10)
      ? { npm_config_min_release_age: String(days) }
      : { npm_config_before: new Date(now - days * DAY).toISOString() },
    note: isSince(version, 17)
      ? null
      : `npm ${version} reads no min-release-age-exclude list, so every package waits ${days} days. The way out: npm install -g npm@11`,
  };
}

// What npm answers on stdout
async function askNpm(args, cwd) {
  const child = spawn('npm', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const [out, err, [code]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, 'close')]);

  if (code !== 0) {
    throw new Error(`npm ${args.join(' ')} failed: ${err.trim()}`);
  }

  return out.trim();
}

// The folder npm works in for these args: none for a global install
async function npmDir(args, cwd) {
  const typed = readFlags(args);

  if (typed['--global'] || typed['--location'] === 'global') {
    return null;
  }

  return askNpm(['prefix', ...(typed['--prefix'] ? [`--prefix=${typed['--prefix']}`] : [])], cwd);
}

// The names npm lets through in a folder, whatever their age. In a workspace
// folder npm refuses `config`, so the root is asked, whose .npmrc npm reads there.
async function exemptIn(cwd) {
  const [version, dir] = await Promise.all([askNpm(['--version'], cwd), npmDir([], cwd)]);
  const list = isSince(version, 17) ? await askNpm(['config', 'get', 'min-release-age-exclude'], dir) : '';

  return list.split(',').map((name) => name.trim()).filter(Boolean);
}

// The rule for one command: the environment that holds the wait, its days, and a
// note to print. An install from a lock file takes what the lock names: its
// versions waited when it was made.
async function hold({ bin, args, cwd }) {
  // npx is `npm exec`
  const own = bin === 'npm' ? args : npxArgs(args);
  const version = await askNpm(['--version'], cwd);

  return { ...ageEnv({ version, args: own }), days: waitDays(own) };
}

// The program CI starts: `node age.js <command> [args...]`
async function run([command, ...args]) {
  const { env, note } = await hold({ bin: command, args, cwd: process.cwd() });

  if (note) {
    console.error(note);
  }

  // Socket's own program finds no bare npm on Windows
  const bin = process.platform === 'win32' && /^np[mx]$/.test(command) ? `${command}.cmd` : command;
  const child = spawn('sfw', [bin, ...args], { stdio: [childStdin(), 'inherit', 'inherit'], env: { ...process.env, ...env } });
  const [code] = await once(child, 'close');

  process.exitCode = code ?? 1;
}

if (require.main === module) {
  run(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}

// Export
module.exports = {
  MIN_AGE_DAYS,
  isExempt,
  npmDir,
  exemptIn,
  ageEnv,
  hold,
};
