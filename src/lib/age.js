// Libraries: Node's own alone, since CI runs this file where no package is installed
const fs = require('fs');
const path = require('path');
const { once } = require('events');
const { text } = require('stream/consumers');
const { setTimeout } = require('timers/promises');
const { childStdin, spawn } = require('./spawn');

// The wait, and the packages that skip it: the owner's own
const MIN_AGE_DAYS = 7;
const EXEMPT = require('./exempt.json');

const DAY = 24 * 60 * 60 * 1000;
const LOCK_FILES = ['npm-shrinkwrap.json', 'package-lock.json'];

// npm's verbs that install what the lock names, with no wait of their own, each
// with npm's aliases and typos (its lib/utils/cmd-list.js): ci always, the
// others where node_modules is missing
const CI_VERBS = ['ci', 'clean-install', 'ic', 'install-clean', 'isntall-clean', 'install-ci-test', 'cit', 'clean-install-test', 'sit'];
const INSTALL_VERBS = [
  'install', 'add', 'i', 'in', 'ins', 'inst', 'insta', 'instal', 'isnt', 'isnta', 'isntal', 'isntall',
  'install-test', 'it',
  'update', 'u', 'up', 'upgrade', 'udpate',
  'uninstall', 'unlink', 'remove', 'rm', 'r', 'un',
  'dedupe', 'ddp',
  'link', 'ln',
  'prune',
];

// Verbs whose next word is a free name: `npm run ci` is no ci
const NAME_VERBS = [
  'run', 'run-script', 'test', 'exec', 'x', 'init', 'create', 'view', 'info', 'show', 'config',
  'dist-tag', 'owner', 'team', 'cache', 'help',
];
const VERBS = [...CI_VERBS, ...INSTALL_VERBS, ...NAME_VERBS];

// npm's flags whose value may be the next word, which is then no verb and no tool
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

// What a command types for npm itself. As npm reads it, the last of a flag wins
// and nothing after -- counts.
function readArgs(args) {
  const typed = {};

  for (let i = 0; i < args.length && args[i] !== '--'; i++) {
    const [word, value] = args[i].split(/=(.*)/s);
    const flag = SHORT_FLAGS[word] || word;

    if (VALUE_FLAGS.includes(flag)) {
      typed[flag] = value ?? args[++i];
    } else if (flag === '--global') {
      typed[flag] = true;
    } else if (VERBS.includes(flag)) {
      typed.verb ??= flag;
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
  const typed = readArgs(args);

  if (Date.parse(typed['--before'])) {
    return 0;
  }

  return typed['--min-release-age'] >= 0 ? Number(typed['--min-release-age']) : MIN_AGE_DAYS;
}

// Whether an npm version is 11.<minor> or newer: 11.10 is the first to hold an
// age, 11.17 the first to take a list of exempt packages
function isSince(version, minor) {
  const [major, own] = version.split('.').map(Number);
  return major > 11 || (major === 11 && own >= minor);
}

// The environment that makes one npm version hold the wait
function ageEnv({ version, args, lines, now = Date.now() }) {
  const days = waitDays(args);

  if (days === 0) {
    return { env: {}, note: null };
  }

  const env = isSince(version, 10)
    ? { npm_config_min_release_age: String(days) }
    : { npm_config_before: new Date(now - days * DAY).toISOString() };

  if (isSince(version, 17)) {
    env.npm_config_min_release_age_exclude = [...EXEMPT, ...lines].join(',');
    return { env, note: null };
  }

  return {
    env,
    note: `npm ${version} has no list of exempt packages, so your own wait ${days} days too. The way out: npm install -g npm@11`,
  };
}

// The names a project's own .npmrc exempts. npm lets the environment replace
// these lines, so npu hands npm both.
function exemptLines(dir) {
  const file = path.join(dir, '.npmrc');
  const config = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

  return [...config.matchAll(/^[ \t]*min-release-age-exclude(?:\[\])?[ \t]*=([^;#\r\n]*)/gm)]
    .flatMap(([, value]) => value.split(','))
    .map((name) => name.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

// The lock file npm reads in a folder
function lockFile(dir) {
  return LOCK_FILES.map((name) => path.join(dir, name)).find((file) => fs.existsSync(file));
}

// The registry releases a lock names, one per package file
function lockReleases(lock) {
  // A lock from npm 6 nests its packages under `dependencies`
  const nested = (packages = {}) => Object.entries(packages).flatMap(([name, entry]) => [[name, entry], ...nested(entry.dependencies)]);
  const entries = lock.packages ? Object.entries(lock.packages) : nested(lock.dependencies);

  // An address that a package.json names is no registry release: it has no date
  const addresses = new Set(entries.flatMap(([, entry]) => {
    return Object.values({ ...entry.dependencies, ...entry.devDependencies, ...entry.optionalDependencies, ...entry.peerDependencies });
  }));

  const releases = new Map();
  for (const [location, entry] of entries) {
    if (/^https?:/.test(entry.resolved) && !addresses.has(entry.resolved)) {
      const name = entry.name || location.split('node_modules/').pop();
      releases.set(entry.resolved, { name, version: entry.version, url: entry.resolved });
    }
  }

  return [...releases.values()];
}

// A lost request is asked again twice, as npm does, and so is one the registry
// was too busy for: a large lock is a thousand, and one must not stop the install
async function ask(url, options, again = 2) {
  try {
    const answer = await fetch(url, options);
    const busy = [408, 420, 429].includes(answer.status) || answer.status >= 500;

    if (!busy || again === 0) {
      return answer;
    }
  } catch (e) {
    if (again === 0) {
      throw e;
    }
  }

  await setTimeout(1000);
  return ask(url, options, again - 1);
}

// When a release came out. The day its file was stored needs no download, and
// an old file is always an old release. A young file may be an old release
// stored late, so there the registry's own date decides (NaN when it has none).
async function releaseTime({ name, version, url }, limit) {
  const file = await ask(url, { method: 'HEAD' });
  const stored = file.ok ? Date.parse(file.headers.get('last-modified')) : NaN;

  if (stored <= limit) {
    return stored;
  }

  const answer = await ask(url.includes('/-/') ? url.split('/-/')[0] : new URL(`/${name.replace('/', '%2f')}`, url));
  if (!answer.ok) {
    throw new Error(`HTTP ${answer.status}`);
  }

  return Date.parse((await answer.json()).time?.[version]);
}

// The releases a folder's lock names that are too young to install
async function youngInLock({ dir, args, lines }) {
  const now = Date.now();
  const days = waitDays(args);
  const file = lockFile(dir);

  if (days === 0 || !file) {
    return [];
  }

  const limit = now - days * DAY;
  const releases = lockReleases(JSON.parse(fs.readFileSync(file, 'utf8')))
    .filter(({ name }) => !isExempt(name, [...EXEMPT, ...lines]));
  const times = new Map();

  // 32 at a time, so a large lock opens no thousand connections at once
  const queue = [...releases];
  await Promise.all(Array.from({ length: 32 }, async () => {
    for (let release = queue.shift(); release; release = queue.shift()) {
      try {
        times.set(release, await releaseTime(release, limit));
      } catch (e) {
        queue.length = 0;
        throw new Error(`npu cannot read the date of ${release.name}@${release.version}: ${e.cause?.message || e.message}. The way out: add min-release-age-exclude[]=${release.name} to .npmrc.`, { cause: e });
      }
    }
  }));

  return releases.filter((release) => times.get(release) > limit).map((release) => ({
    name: release.name,
    version: release.version,
    days: Math.floor((now - times.get(release)) / DAY),
    free: new Date(times.get(release) + days * DAY).toISOString().split('T')[0],
  }));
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

// npm's version, the folder it uses, and the names that folder's project exempts
async function askProject(cwd, prefix) {
  const [version, dir] = await Promise.all([
    askNpm(['--version'], cwd),
    askNpm(['prefix', ...(prefix ? [`--prefix=${prefix}`] : [])], cwd),
  ]);

  return { version, dir, lines: exemptLines(dir) };
}

// The names npm lets through in a folder, whatever their age
async function exemptIn(cwd) {
  const { version, lines } = await askProject(cwd);
  return isSince(version, 17) ? [...EXEMPT, ...lines] : [];
}

// The rule for one command: the environment that holds the wait, its days, a note
// to print, the text that stops a lock that is too young, and the folder npm
// works in (none for a global install)
async function hold({ bin, args, cwd }) {
  // npx is `npm exec`, which reads no lock. Nor does any other command here.
  const own = bin === 'npm' ? args : ['exec', ...npxArgs(args)];
  const typed = readArgs(own);
  const isGlobal = typed['--global'] || typed['--location'] === 'global';
  const { version, dir, lines } = await askProject(cwd, typed['--prefix']);
  const days = waitDays(own);

  const readsLock = CI_VERBS.includes(typed.verb)
    || (INSTALL_VERBS.includes(typed.verb) && !isGlobal && !fs.existsSync(path.join(dir, 'node_modules')));
  const young = readsLock ? await youngInLock({ dir, args: own, lines }) : [];

  return {
    ...ageEnv({ version, args: own, lines }),
    days,
    stop: young.length > 0 ? stopText(typed.verb, path.basename(lockFile(dir)), days, young) : null,
    dir: isGlobal ? null : dir,
  };
}

function stopText(verb, file, days, young) {
  const named = young.map((release) => `${release.name}@${release.version} (${release.days} days old, free on ${release.free})`);
  const ways = [...new Set(young.map(({ name }) => `min-release-age-exclude[]=${name}`))];

  return `npm ${verb} stopped: ${file} names ${young.length} release(s) under ${days} days old: ${named.join(', ')}. Wait, or add ${ways.join(' and ')} to .npmrc.`;
}

// The program CI starts: `node age.js <command> [args...]`
async function run([command, ...args]) {
  const { env, note, stop } = await hold({ bin: command, args, cwd: process.cwd() });

  if (stop || note) {
    console.error(stop || note);
  }

  if (stop) {
    process.exitCode = 1;
    return;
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
  EXEMPT,
  isExempt,
  exemptIn,
  ageEnv,
  hold,
};
