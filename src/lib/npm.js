// Libraries
const jetpack = require('fs-jetpack');
const path = require('path');
const version = require('wonderful-version');
const { isExempt } = require('./age');

// Move the installed copies of these packages into a dot folder, which npm does
// not look into, until settle(succeeded) ends the install. Over a copy that
// stands, npm trusts its hidden lockfile and calls even a stale one "up to date".
function setAside(names, dir) {
  const modules = path.join(dir, 'node_modules');
  const aside = path.join(modules, '.npu-aside');
  const installed = [...new Set(names)].filter((name) => jetpack.exists(path.join(modules, name)));
  const moved = [];

  if (installed.length === 0) {
    return () => {};
  }

  // npm may end well and install nothing (--dry-run, a dropped optional
  // package), so a copy with nothing in its place goes back then too
  function settle(succeeded) {
    for (const name of moved) {
      const home = path.join(modules, name);

      if (!succeeded || !jetpack.exists(home)) {
        jetpack.remove(home);
        jetpack.move(path.join(aside, name), home);
      }
    }
    jetpack.remove(aside);
  }

  // A run that was killed left its copies there
  jetpack.remove(aside);

  try {
    for (const name of installed) {
      jetpack.move(path.join(modules, name), path.join(aside, name));
      moved.push(name);
    }
  } catch (e) {
    settle(false);
    throw e;
  }

  return settle;
}

// Remove node_modules entries by their lockfile location (e.g.
// "node_modules/mocha/node_modules/brace-expansion"), nested copies included
function removeLocations(locations, cwd) {
  const base = cwd || process.cwd();

  for (const location of locations) {
    jetpack.remove(path.join(base, location));
  }
}

// Find packages where the physical node_modules copy doesn't match what the
// hidden lockfile (node_modules/.package-lock.json) claims is installed.
// This desync is what makes npm silently no-op installs: npm trusts the hidden
// lockfile over the physical files, so a stale or partially-extracted copy is
// never repaired by `npm install`. Created by interrupted or Socket-blocked
// installs that advance the lockfiles without extracting files.
// Returns [{ loc, lockfileVersion, diskVersion }] — diskVersion null = missing.
function findDesynced(cwd) {
  const base = cwd || process.cwd();
  const hidden = jetpack.read(path.join(base, 'node_modules', '.package-lock.json'), 'json');

  if (!hidden) {
    return [];
  }

  const desynced = [];

  for (const [loc, info] of Object.entries(hidden.packages || {})) {
    if (!loc.startsWith('node_modules/') || !info.version || info.link) {
      continue;
    }

    const pkgJson = jetpack.read(path.join(base, loc, 'package.json'), 'json');
    const diskVersion = pkgJson?.version || null;

    if (!diskVersion) {
      // Missing optional packages are normal (platform-specific binaries
      // like @esbuild/* and fsevents are skipped on non-matching systems)
      if (info.optional) {
        continue;
      }

      desynced.push({ loc, lockfileVersion: info.version, diskVersion: null });
    } else if (diskVersion !== info.version) {
      desynced.push({ loc, lockfileVersion: info.version, diskVersion });
    }
  }

  return desynced;
}

// The package.json of the copy Node finds for a name from a folder. In a workspace
// folder that is often the root's, so each folder above is looked in too.
function findInstalled(name, dir) {
  const found = jetpack.read(path.join(dir, 'node_modules', name, 'package.json'), 'json');
  const parent = path.dirname(dir);

  return found || parent === dir ? found : findInstalled(name, parent);
}

// Verify that the physical node_modules copies match the expected versions.
// expected is a map of { name: version }. Returns an array of mismatches:
// [{ name, expected, actual }] — empty when everything landed correctly.
function verifyInstalled(expected, cwd) {
  const base = cwd || process.cwd();
  const mismatches = [];

  for (const [name, expectedVersion] of Object.entries(expected)) {
    const cleanExpected = version.clean(expectedVersion);
    const pkgJson = findInstalled(name, base);
    const actual = pkgJson?.version ? version.clean(pkgJson.version) : null;

    if (!actual || !version.is(actual, '==', cleanExpected)) {
      mismatches.push({ name, expected: cleanExpected, actual: actual || 'missing' });
    }
  }

  return mismatches;
}

// Whether a package's release is under minAge days old and not exempt from the wait
function isRecent(pkg, minAge, exempt) {
  return pkg.daysSincePublish != null && pkg.daysSincePublish < minAge && !isExempt(pkg.name, exempt);
}

// The names `npu out` skips for their age: a recent release that these upgrades
// name. One that is installed already too, since npm refuses it all the same.
function tooNew(packages, upgrades, minAge, exempt) {
  return [...packages.values()]
    .filter((pkg) => upgrades[pkg.name] && isRecent(pkg, minAge, exempt))
    .map((pkg) => pkg.name);
}

// Whether an update leaves the current major version behind. Either side may be a
// range (^1.2.3), and no latest version is no update.
function isMajorUpdate(current, latest) {
  return Boolean(latest) && version.major(latest) !== version.major(current);
}

// Export
module.exports = {
  setAside,
  removeLocations,
  findDesynced,
  findInstalled,
  verifyInstalled,
  isRecent,
  tooNew,
  isMajorUpdate,
};
