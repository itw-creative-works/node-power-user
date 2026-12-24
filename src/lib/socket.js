// Libraries
const { execute } = require('node-powertools');
const { hold, npmDir } = require('./age');
const { setAside } = require('./npm');
const { childStdin, spawn } = require('./spawn');
const logger = new (require('./logger'))('node-power-user', { stderr: true });

// Check if sfw (Socket Firewall) is installed
let _sfwVersion = undefined;
async function isFirewallAvailable() {
  if (_sfwVersion !== undefined) {
    return !!_sfwVersion;
  }

  try {
    _sfwVersion = (await execute('sfw --version', { log: false })).trim();
  } catch (e) {
    _sfwVersion = null;
  }

  return !!_sfwVersion;
}

// Log firewall status upfront (call at the start of commands)
async function check(options) {
  options = options || {};

  const available = await isFirewallAvailable();

  if (available) {
    logger.log(logger.format.green(`${_sfwVersion} — supply chain protection enabled.`));
  } else {
    logger.error('Socket Firewall (sfw) is not installed. Installs are NOT protected against supply chain attacks.');
    logger.error(`Install it with: ${logger.format.cyan('npm install -g sfw')}`);

    if (!options.force) {
      logger.error('Refusing to proceed without firewall protection. Use --force to bypass.');
      throw new Error('Socket Firewall is not installed.');
    }

    logger.warn('Bypassing firewall protection (--force flag detected).');
  }

  return available;
}

// Markers Socket Firewall prints when it ACTUALLY blocks something (sourced
// from the sfw-free v1.12.0 report output). sfw passes the wrapped command's
// exit code through, so a non-zero exit alone does NOT mean a block — a
// failing test suite exits non-zero too.
const BLOCK_MARKERS = [
  /blocked [1-9]\d* packages?:/i,                  // " - blocked 1 package: <purl> - <reason>"
  /Blocked (?:Packages|Hostnames) \([1-9]\d*\)/i,  // report section headers
  /SUMMARY: [1-9]\d* item\(s\) blocked/i,          // report summary line
];

// Check command output for sfw's block report
function isBlockOutput(output) {
  return BLOCK_MARKERS.some((marker) => marker.test(output || ''));
}

// Run a bin and its args, output streaming live, each arg reaching the child
// as written. It goes through sfw and holds the wait; force drops sfw alone,
// plain (a run that downloads nothing) both. A failed run throws err.code and
// err.reason, 'sfw-blocked' or 'command-failed'; an error before it, neither.
async function wrap(bin, args, options) {
  const { force, plain, replace } = options || {};

  const { env, note, days } = plain ? {} : await hold({ bin, args, cwd: process.cwd() });

  if (note) {
    logger.warn(note);
  }

  const wrapped = !force && !plain && await isFirewallAvailable();
  const [file, fileArgs] = wrapped ? ['sfw', [bin, ...args]] : [bin, args];

  let output = '';

  // With force, stderr alone is piped, to read npm's refusal
  const config = {
    stdio: wrapped ? [childStdin(), 'pipe', 'pipe'] : ['inherit', 'inherit', plain ? 'inherit' : 'pipe'],
    env: { ...process.env, ...env },
  };

  // A child on pipes (not a TTY) drops its color in most CLIs: restore it,
  // but only when npu itself is printing to a real TTY
  if (!plain && process.stdout.isTTY) {
    config.env.FORCE_COLOR = '1';
  }

  // The installed copies of the packages this run replaces: a global install has none
  const dir = replace?.length ? await npmDir(args, process.cwd()) : null;
  const settle = dir ? setAside(replace, dir) : null;
  let code;
  let spawnError;

  try {
    ({ code, spawnError } = await new Promise((resolve) => {
      const child = spawn(file, fileArgs, config);

      // Echo piped output through LIVE (and capture it for block detection)
      // instead of letting it buffer invisibly until the process exits
      if (child.stdout) {
        child.stdout.on('data', (chunk) => {
          output += chunk.toString();
          process.stdout.write(chunk);
        });
      }

      if (child.stderr) {
        child.stderr.on('data', (chunk) => {
          output += chunk.toString();
          process.stderr.write(chunk);
        });
      }

      child.on('error', (e) => resolve({ code: null, spawnError: e }));
      child.on('close', (exitCode) => resolve({ code: exitCode }));
    }));
  } finally {
    settle?.(code === 0);
  }

  if (code === 0) {
    return;
  }

  // npm's own words for a release it refuses for its date, and for one that does not exist
  if (days && output.includes('with a date before')) {
    logger.warn(`npu takes no release under ${days} days old. If that one is, wait, or add --min-release-age=0 to this one command.`);
  }

  const blocked = wrapped && isBlockOutput(output);
  const err = blocked
    ? new Error('Blocked by Socket Firewall: it flagged a risky package.')
    : new Error(spawnError ? `Could not run ${file}: ${spawnError.message}` : `Command failed with exit code ${code === null ? 1 : code}.`);

  err.reason = blocked ? 'sfw-blocked' : 'command-failed';
  err.code = code === null ? 1 : code;
  throw err;
}

// Socket Firewall handles protection at install time — no separate audit step needed
async function audit() {}

// Export
module.exports = {
  isAvailable: isFirewallAvailable,
  check,
  wrap,
  audit,
  isBlockOutput,
};
