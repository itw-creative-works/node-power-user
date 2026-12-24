// Libraries
const logger = new (require('../lib/logger'))('node-power-user');
const chalk = require('chalk').default;
const { table } = require('table');
const jetpack = require('fs-jetpack');
const path = require('path');
const version = require('wonderful-version');
const inquirer = require('@inquirer/prompts');
const ncu = require('npm-check-updates');
const socket = require('../lib/socket');
const npm = require('../lib/npm');
const { MIN_AGE_DAYS, exemptIn } = require('../lib/age');
const { execute } = require('node-powertools');

// Load package.json
const projectPath = process.cwd();

// The package.json block of each dependency type
const BLOCKS = {
  dev: 'devDependencies',
  peer: 'peerDependencies',
  optional: 'optionalDependencies',
  prod: 'dependencies',
};

// Module
module.exports = async function (options) {
  const packageJsonPath = path.join(projectPath, 'package.json');
  const lockfilePath = path.join(projectPath, 'package-lock.json');
  let projectJson = jetpack.read(packageJsonPath, 'json');

  // Check if package.json exists
  if (!projectJson) {
    logger.error('No package.json found in the current directory.');
    return {};
  }

  // Check socket status upfront (blocks if not installed unless --force)
  await socket.check({ force: options.force });

  if (options.force) {
    logger.warn(chalk.red('--force flag detected — Socket supply chain protection is bypassed!'));
  }

  // Log start
  logger.log(`Checking packages for ${logger.format.bold(projectJson.name || 'Unknown Project')}...`);

  // Detect desync between the hidden lockfile and the physical node_modules —
  // desynced copies make npm silently no-op installs (it trusts the lockfile
  // over the disk), which is what traps projects in reconcile/update loops
  const desynced = npm.findDesynced(projectPath);

  // Parse --ignore flag (comma-separated list of package names to skip)
  const ignoreList = (options.ignore || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  if (ignoreList.length > 0) {
    logger.log(chalk.dim(`Ignoring: ${ignoreList.join(', ')}`));
  }

  // A typed age, under either name, goes to npm too, on every install below. A
  // bare flag is no age.
  const typedAge = [options.minAge, options.minReleaseAge].map((age) => parseFloat(age)).find((age) => age >= 0);
  const minAge = typedAge ?? MIN_AGE_DAYS;
  const ageArgs = typedAge === undefined ? [] : [`--min-release-age=${typedAge}`];

  // Run ncu for patch, minor, and latest (include peer dependencies)
  const ncuOptions = {
    packageFile: packageJsonPath,
    dep: 'prod,dev,peer,optional',
    ...(ignoreList.length > 0 ? { reject: ignoreList } : {}),
  };

  const [patchUpgrades, minorUpgrades, latestUpgrades, exempt] = await Promise.all([
    ncu.run({ ...ncuOptions, target: 'patch' }),
    ncu.run({ ...ncuOptions, target: 'minor' }),
    ncu.run({ ...ncuOptions, target: 'latest' }),
    exemptIn(projectPath),
  ]);

  // Get all dependencies
  const allDependencies = Object.assign(
    {},
    projectJson.dependencies,
    projectJson.devDependencies,
    projectJson.peerDependencies,
    projectJson.optionalDependencies
  );

  // Build unified package data
  const allPackages = new Map();

  for (const dep of Object.keys(allDependencies).filter(d => !ignoreList.includes(d))) {
    const packageVersion = version.clean(allDependencies[dep]);
    const installedJson = npm.findInstalled(dep, projectPath);
    const installedVersion = installedJson?.version ? version.clean(installedJson.version) : null;

    const patchVersion = patchUpgrades[dep] ? version.clean(patchUpgrades[dep]) : null;
    const minorVersion = minorUpgrades[dep] ? version.clean(minorUpgrades[dep]) : null;
    const latestVersion = latestUpgrades[dep] ? version.clean(latestUpgrades[dep]) : null;

    // Check if this package needs attention
    const hasDiscrepancy = installedVersion && !version.is(installedVersion, '==', packageVersion);
    const hasUpdate = [patchVersion, minorVersion, latestVersion].some((v) => v && v !== packageVersion);

    if (hasDiscrepancy || hasUpdate) {
      allPackages.set(dep, {
        name: dep,
        packageVersion,
        installedVersion: installedVersion || '?',
        patchVersion,
        minorVersion,
        latestVersion,
        type: getDependencyType(projectJson, dep),
        hasDiscrepancy,
        hasMajorUpdate: npm.isMajorUpdate(packageVersion, latestVersion),
      });
    }
  }

  // Fetch publish dates for packages with updates
  if (allPackages.size > 0) {
    await Promise.all([...allPackages.values()].map(async (pkg) => {
      try {
        const output = await execute(`npm view ${pkg.name} time --json`, { log: false });
        pkg.times = JSON.parse(output);
        const publishDate = pkg.times[pkg.latestVersion];
        if (publishDate) {
          pkg.publishedDate = new Date(publishDate);
          pkg.daysSincePublish = daysSince(publishDate);
        }
      } catch {
        // With no date a package is not skipped here. npm itself then refuses a
        // young one, or drops it without failing where it is optional.
      }
    }));
  }

  // Display unified table
  if (allPackages.size === 0 && desynced.length === 0) {
    logger.log(logger.format.green('\nAll packages are up to date!'));
    return { allPackages, desynced };
  }

  if (allPackages.size > 0) {
    const dataTable = [['Package', 'package.json', 'Installed', 'Latest', 'Released', 'Type']];

    for (const pkg of allPackages.values()) {
      const pkgVersionColor = pkg.hasDiscrepancy ? 'red' : 'green';

      // Format latest version - show major updates in magenta
      let latestDisplay;
      if (pkg.latestVersion) {
        if (pkg.hasMajorUpdate) {
          latestDisplay = chalk.magenta(`${pkg.latestVersion} ⚠`);
        } else if (pkg.latestVersion !== pkg.installedVersion) {
          latestDisplay = chalk.cyan(pkg.latestVersion);
        } else {
          latestDisplay = chalk.green(pkg.latestVersion);
        }
      } else {
        latestDisplay = chalk.dim('-');
      }

      let releasedDisplay;
      if (pkg.daysSincePublish != null) {
        const dateStr = pkg.publishedDate.toISOString().split('T')[0];
        const display = `${dateStr} (${pkg.daysSincePublish}d)`;
        releasedDisplay = npm.isRecent(pkg, minAge, exempt) ? chalk.magenta(`${display} ⚠`) : chalk.dim(display);
      } else {
        releasedDisplay = chalk.dim('-');
      }

      dataTable.push([
        pkg.name,
        chalk[pkgVersionColor](pkg.packageVersion),
        chalk.green(pkg.installedVersion),
        latestDisplay,
        releasedDisplay,
        pkg.type,
      ]);
    }

    console.log(table(dataTable));

    const hasMajorUpdates = [...allPackages.values()].some(pkg => pkg.hasMajorUpdate);
    const hasRecentReleases = [...allPackages.values()].some(pkg => npm.isRecent(pkg, minAge, exempt));
    if (hasMajorUpdates || hasRecentReleases) {
      const legends = [];
      if (hasMajorUpdates) legends.push(chalk.magenta('⚠ = major version (breaking changes)'));
      if (hasRecentReleases) legends.push(chalk.magenta(`⚠ = published < ${minAge} days ago (auto-skipped)`));
      logger.log(chalk.dim('Legend: ') + legends.join(chalk.dim(' · ')));
    }
  }

  // Warn about desynced copies — includes transitive deps the table can't show
  if (desynced.length > 0) {
    logger.warn(`${desynced.length} package(s) on disk don't match what package-lock.json claims is installed (stale or partial installs):`);
    for (const d of desynced.slice(0, 10)) {
      logger.warn(`  • ${d.loc.replace(/^node_modules\//, '')} — lockfile has ${d.lockfileVersion}, disk has ${d.diskVersion || 'nothing'}`);
    }
    if (desynced.length > 10) {
      logger.warn(`  …and ${desynced.length - 10} more`);
    }
  }

  // Separate discrepancies into two categories:
  // - "behind": node_modules has an OLDER version than package.json wants (needs npm install)
  // - "ahead": node_modules has a NEWER version than package.json specifies (reconcile package.json)
  const discrepancies = [...allPackages.values()].filter(pkg => pkg.hasDiscrepancy);
  const behindPackages = discrepancies.filter(pkg =>
    pkg.installedVersion !== '?' && version.is(pkg.installedVersion, '<', pkg.packageVersion)
  );
  const aheadPackages = discrepancies.filter(pkg =>
    pkg.installedVersion !== '?' && version.is(pkg.installedVersion, '>', pkg.packageVersion)
  );
  const unknownPackages = discrepancies.filter(pkg => pkg.installedVersion === '?');

  // Get counts for menu (only show a tier if it offers upgrades beyond the tier below)
  const patchCount = Object.keys(patchUpgrades).length;
  const minorCount = Object.keys(minorUpgrades).length;
  const majorCount = Object.keys(latestUpgrades).length;

  // Check if minor offers any versions beyond what patch gives
  const hasMinorBeyondPatch = Object.keys(minorUpgrades).some(dep =>
    minorUpgrades[dep] !== (patchUpgrades[dep] || allDependencies[dep])
  );

  // Check if major/latest offers any versions beyond what minor gives
  const hasMajorBeyondMinor = Object.keys(latestUpgrades).some(dep =>
    npm.isMajorUpdate(allDependencies[dep], latestUpgrades[dep])
  );

  // If noPrompt, return data without showing menu (used by tests)
  if (options.noPrompt) {
    return { allPackages, desynced };
  }

  // Check for shortcut flags (skip menu)
  let action = null;
  if (options.heal) {
    action = 'heal';
  } else if (options.sync) {
    action = 'sync';
  } else if (options.r || options.reconcile) {
    action = 'reconcile';
  } else if (options.P || options.patch) {
    action = 'patch';
  } else if (options.m || options.minor) {
    action = 'minor';
  } else if (options.M || options.major) {
    action = 'latest';
  }

  // If no shortcut, show menu
  if (!action) {
    const choices = [];

    // "Heal" reinstalls copies whose disk state doesn't match the lockfile
    if (desynced.length > 0) {
      choices.push({
        name: `Heal (${desynced.length}) - reinstall copies that don't match package-lock.json`,
        value: 'heal',
      });
    }

    // "Sync" installs packages where node_modules is behind package.json
    const syncCount = behindPackages.length + unknownPackages.length;
    if (syncCount > 0) {
      choices.push({
        name: `Sync (${syncCount}) - install packages to match package.json`,
        value: 'sync',
      });
    }

    // "Reconcile" updates package.json where node_modules is ahead
    if (aheadPackages.length > 0) {
      choices.push({
        name: `Reconcile (${aheadPackages.length}) - sync package.json to installed versions`,
        value: 'reconcile',
      });
    }

    if (patchCount > 0) {
      choices.push({
        name: `Patch (${patchCount}) - safe bug fixes only`,
        value: 'patch',
      });
    }

    if (hasMinorBeyondPatch) {
      choices.push({
        name: `Minor (${minorCount}) - new features, no breaking changes`,
        value: 'minor',
      });
    }

    if (hasMajorBeyondMinor) {
      choices.push({
        name: `Major (${majorCount}) - all updates including breaking changes ⚠`,
        value: 'latest',
      });
    }

    choices.push({ name: 'Exit', value: 'exit' });

    action = await inquirer.select({
      message: 'What would you like to do?',
      choices,
    });
  }

  if (action === 'exit') {
    return { allPackages, desynced };
  }

  // Handle heal — reinstall node_modules copies that don't match the hidden
  // lockfile. Desynced copies make npm silently no-op installs, which traps
  // projects in reconcile/update loops where nothing ever actually changes.
  if (action === 'heal') {
    if (desynced.length === 0) {
      logger.log(logger.format.green('\nNothing to heal — node_modules matches package-lock.json.'));
      return { allPackages, desynced, healed: false };
    }

    const lockfileBackup = jetpack.read(lockfilePath);

    logger.log(logger.format.cyan(`\nRemoving ${desynced.length} desynced copies and reinstalling...`));
    npm.removeLocations(desynced.map(d => d.loc), projectPath);

    try {
      await socket.wrap('npm', ['install', ...ageArgs], { force: options.force });
    } catch (e) {
      // Restore the lockfile so the failed run can't advance it further
      if (lockfileBackup) {
        jetpack.write(lockfilePath, lockfileBackup);
      }

      // npm never started: cli.js prints why
      if (!e.reason) {
        throw e;
      }

      process.exitCode = e.code;

      if (e.reason === 'command-failed') {
        logger.log('');
        logger.log('Fix the npm error above and re-run with --heal — the removed copies will reinstall then.');
        return { allPackages, desynced, healed: false };
      }

      reportSocketBlock(e, 'npu out --heal --force');
      return { allPackages, desynced, healed: false };
    }

    // Confirm disk and lockfile are actually back in sync
    const remaining = npm.findDesynced(projectPath);
    if (remaining.length > 0) {
      process.exitCode = 1;
      logger.error(`\n${remaining.length} package(s) are still desynced after reinstalling:`);
      remaining.slice(0, 10).forEach(d => logger.error(`  • ${d.loc.replace(/^node_modules\//, '')} — lockfile has ${d.lockfileVersion}, disk has ${d.diskVersion || 'nothing'}`));
      logger.log(`Try a clean install: ${logger.format.cyan('rm -rf node_modules && npm install')}`);
      return { allPackages, desynced, healed: false };
    }

    try {
      await socket.audit({ force: options.force });
    } catch (e) {
      logger.error(`Audit warning: ${e.message}`);
    }

    logger.log(logger.format.green(`\nHealed ${desynced.length} package(s) — node_modules now matches package-lock.json.`));
    return { allPackages, desynced, healed: true };
  }

  // Handle sync — run npm install for packages where node_modules is behind package.json
  if (action === 'sync') {
    const toSync = [...behindPackages, ...unknownPackages];

    if (toSync.length === 0) {
      logger.log(logger.format.green('\nNothing to sync — node_modules already matches package.json.'));
      return { allPackages, desynced, synced: false };
    }

    const installArgs = ['install', ...toSync.map(pkg => `${pkg.name}@${pkg.packageVersion}`), ...ageArgs];
    logger.log(logger.format.cyan(`\nRunning npm ${installArgs.join(' ')}...`));

    const lockfileBackup = jetpack.read(lockfilePath);

    try {
      await socket.wrap('npm', installArgs, { force: options.force, replace: toSync.map(pkg => pkg.name) });
    } catch (e) {
      // Restore the lockfile so a blocked/failed install can't leave it
      // advanced past the physical files (that desync is what mints loops)
      if (lockfileBackup) {
        jetpack.write(lockfilePath, lockfileBackup);
      }

      // npm never started: cli.js prints why
      if (!e.reason) {
        throw e;
      }

      process.exitCode = e.code;

      if (e.reason === 'command-failed') {
        logger.log('');
        logger.log('Fix the npm error above and retry.');
        return { allPackages, desynced, synced: false };
      }

      reportSocketBlock(e, 'npu out --sync --force');
      return { allPackages, desynced, synced: false };
    }

    // Confirm the installs physically landed in node_modules
    const expected = Object.fromEntries(toSync.map(pkg => [pkg.name, pkg.packageVersion]));
    if (reportMismatches(npm.verifyInstalled(expected, projectPath), projectJson)) {
      return { allPackages, desynced, synced: false };
    }

    try {
      await socket.audit({ force: options.force });
    } catch (e) {
      logger.error(`Audit warning: ${e.message}`);
    }

    logger.log(logger.format.green(`\nSynced ${toSync.length} package(s) to match package.json.`));
    return { allPackages, desynced, synced: true };
  }

  // Handle reconcile — update package.json for packages where node_modules is ahead.
  // Strictly ahead-only: packages where node_modules is BEHIND are a sync problem,
  // and downgrading package.json to match them would mask a stale install.
  if (action === 'reconcile') {
    if (aheadPackages.length === 0) {
      logger.log('\nNothing to reconcile — no installed packages are ahead of package.json.');

      const syncCount = behindPackages.length + unknownPackages.length;
      if (syncCount > 0) {
        logger.log(`${syncCount} package(s) are behind package.json — run ${logger.format.cyan('npu out --sync')} to install them.`);
      }

      return { allPackages, desynced, reconciled: false };
    }

    projectJson = jetpack.read(packageJsonPath, 'json');

    for (const pkg of aheadPackages) {
      projectJson[BLOCKS[pkg.type]][pkg.name] = `^${pkg.installedVersion}`;
    }

    jetpack.write(packageJsonPath, projectJson);
    logger.log(logger.format.green(`\nReconciled ${aheadPackages.length} package(s) in package.json.`));

    return { allPackages, desynced, reconciled: true };
  }

  // Handle patch/minor/major updates
  const allUpgrades = action === 'patch' ? patchUpgrades
    : action === 'minor' ? minorUpgrades
    : latestUpgrades;

  // Filter out packages whose target version was published too recently. It may
  // not be the newest version, so each package gets its target's own age here.
  const targets = new Map([...allPackages].map(([name, pkg]) => [name, {
    ...pkg,
    daysSincePublish: daysSince(pkg.times?.[version.clean(allUpgrades[name])]),
  }]));
  const tooNew = npm.tooNew(targets, allUpgrades, minAge, exempt);

  const upgrades = {};
  for (const [name, ver] of Object.entries(allUpgrades)) {
    if (!tooNew.includes(name)) {
      upgrades[name] = ver;
    }
  }

  if (tooNew.length > 0) {
    logger.warn(`\nSkipped ${tooNew.length} package(s) published < ${minAge} days ago:`);
    for (const name of tooNew) {
      logger.warn(`  ${chalk.magenta('⚠')} ${name}@${version.clean(allUpgrades[name])} (${targets.get(name).daysSincePublish}d old)`);
    }
    logger.log(chalk.dim(`Use --min-age 0 to include all packages regardless of age.`));
  }

  const packageNames = Object.keys(upgrades);

  if (packageNames.length === 0) {
    logger.log(logger.format.green(`\nNothing to update — package.json is already at the requested versions.`));
    return { allPackages, desynced, updated: false, target: action };
  }

  // Back up package.json and package-lock.json before modifying, so a failed
  // install can restore BOTH — restoring only package.json leaves the lockfile
  // advanced past the physical files, which is exactly the desync that mints
  // silent no-op installs
  const packageJsonBackup = jetpack.read(packageJsonPath);
  const lockfileBackup = jetpack.read(lockfilePath);

  const rejectList = [...ignoreList, ...tooNew];
  await ncu.run({
    packageFile: packageJsonPath,
    target: action,
    upgrade: true,
    ...(rejectList.length > 0 ? { reject: rejectList } : {}),
  });

  logger.log(logger.format.green(`\nUpdated ${packageNames.length} package(s) in package.json.`));

  // Install the specific upgraded packages so npm actually pulls them in
  // (plain `npm install` won't upgrade packages that already satisfy the range)
  const installArgs = ['install', ...packageNames.map(name => `${name}@${version.clean(upgrades[name])}`), ...ageArgs];
  logger.log(logger.format.cyan(`\nRunning npm ${installArgs.join(' ')}...`));

  try {
    await socket.wrap('npm', installArgs, { force: options.force, replace: packageNames });
  } catch (e) {
    // Restore both manifests since the bulk install failed
    jetpack.write(packageJsonPath, packageJsonBackup);
    if (lockfileBackup) {
      jetpack.write(lockfilePath, lockfileBackup);
    }
    logger.log('package.json and package-lock.json have been restored to their original state.');

    // npm never started: cli.js prints why
    if (!e.reason) {
      throw e;
    }

    process.exitCode = e.code;

    if (e.reason === 'command-failed') {
      logger.log('');
      logger.log('Fix the npm error above (e.g. resolve peer-dep conflicts) and retry.');
      return { allPackages, desynced, updated: false, target: action };
    }

    logger.log('');
    logger.log('Install blocked. See the output above for details.');
    logger.log('To retry without firewall protection:');
    logger.log(logger.format.cyan(`  npu out --force`));

    return { allPackages, desynced, updated: false, target: action };
  }

  // Confirm the installs physically landed in node_modules
  const expectedUpgrades = Object.fromEntries(packageNames.map(name => [name, version.clean(upgrades[name])]));
  if (reportMismatches(npm.verifyInstalled(expectedUpgrades, projectPath), projectJson)) {
    return { allPackages, desynced, updated: false, target: action };
  }

  // Run full audit after install
  try {
    await socket.audit({ force: options.force });
  } catch (e) {
    logger.error(`Audit warning: ${e.message}`);
  }

  return { allPackages, desynced, updated: true, target: action };
};

function reportSocketBlock(e, retryCommand) {
  logger.log('');
  logger.log('Install blocked. See the output above for details.');
  logger.log('To retry without firewall protection:');
  logger.log(logger.format.cyan(`  ${retryCommand}`));
}

// Helper to report packages that npm claimed to install but didn't physically land.
// An optional package that is missing is none: npm skips one made for another system.
// Returns true if there were mismatches (callers should bail).
function reportMismatches(found, projectJson) {
  const mismatches = found.filter((m) => m.actual !== 'missing' || getDependencyType(projectJson, m.name) !== 'optional');

  if (mismatches.length === 0) {
    return false;
  }

  process.exitCode = 1;
  logger.error('\nnpm reported success but these packages did not actually update in node_modules:');
  for (const m of mismatches) {
    logger.error(`  • ${m.name} — expected ${m.expected}, found ${m.actual}`);
  }
  logger.log(`Try a clean install: ${logger.format.cyan('rm -rf node_modules && npm install')}`);

  return true;
}

// Helper to count the whole days since a publish date (null when there is none)
function daysSince(date) {
  return date ? Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24)) : null;
}

// Helper to determine dependency type
function getDependencyType(packageJson, dep) {
  return Object.keys(BLOCKS).find((type) => packageJson[BLOCKS[type]]?.[dep] !== undefined);
}
