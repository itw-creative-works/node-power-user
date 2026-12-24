// Libraries
const logger = new (require('../lib/logger'))('node-power-user', { stderr: true });
const socket = require('../lib/socket');
const npxArgs = require('../lib/npx-args');

// Tokens that select the install command (positional + flag aliases)
const INSTALL_TOKENS = ['install', 'i', '--install', '-i'];

// Module
module.exports = async function (options) {
  // Parse from RAW argv so every npm flag passes through verbatim
  // (--save-dev, --legacy-peer-deps, --dry-run, ...). npu's own --force goes
  // BEFORE the command token: `npu --force i <package>`.
  const raw = options.raw || [
    ...(options.force ? ['--force'] : []),
    'install',
    ...(options._ || []).slice(1).map(String),
  ];
  const { childArgs, force } = npxArgs.parsePassthroughArgs(raw, INSTALL_TOKENS);

  // The packages typed with a version or tag (e.g. @latest, @^2.0.0): npm
  // re-fetches one only where no old copy stands. A path such as
  // ../@scope/name, or ..\@scope\name on Windows, is no package name.
  const replace = childArgs
    .map((arg) => arg.match(/^((?:@[^/\\@]+\/)?[^/\\@.-][^/\\@]*)@/)?.[1])
    .filter(Boolean);

  const command = `npm install ${npxArgs.quoteArgs(childArgs)}`.trim();

  // Check socket status upfront (blocks if not installed unless --force)
  await socket.check({ force });

  // Log
  logger.log(`Running: ${logger.format.cyan(command)}`);

  // Wrap with Socket Firewall
  try {
    await socket.wrap('npm', ['install', ...childArgs], { force, replace });
  } catch (e) {
    // npm never started: cli.js prints why
    if (!e.reason) {
      throw e;
    }

    process.exitCode = e.code || 1;

    if (e.reason === 'sfw-blocked') {
      logger.log('');
      logger.log('Install blocked. See the output above for details.');
      logger.log('To retry without firewall protection:');
      logger.log(logger.format.cyan(`  npu --force i ${childArgs.join(' ')}`.trim()));
      return;
    }

    logger.log('');
    logger.log('Fix the npm error above (e.g. resolve peer-dep conflicts) and retry.');
    return;
  }

  // Done
  logger.log(logger.format.green('Install complete.'));
};
