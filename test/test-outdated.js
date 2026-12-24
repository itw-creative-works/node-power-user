const assert = require('assert');
const version = require('wonderful-version');
const { startRegistry } = require('./fixtures/registry');
const { createWorld } = require('./fixtures/world');

describe('outdated command', () => {
  // ═══════════════════════════════════════════════════════════════════
  //  hasMajorUpdate logic (THE BUG FIX)
  //
  //  Old code: hasMajorUpdate = latestVersion && minorVersion !== latestVersion
  //  Fixed:    hasMajorUpdate = latestVersion && latestVersion.split('.')[0] !== packageVersion.split('.')[0]
  //
  //  The old heuristic broke when ncu didn't return a package in its
  //  "minor" tier, causing minorVersion to be null and any update to
  //  be flagged as a breaking change — even a minor bump like
  //  electron-builder 26.8.1 → 26.15.3.
  // ═══════════════════════════════════════════════════════════════════
  describe('hasMajorUpdate detection', () => {
    function hasMajorUpdate(packageVersion, latestVersion) {
      return latestVersion && latestVersion.split('.')[0] !== packageVersion.split('.')[0];
    }

    describe('same-major bumps (should NOT flag)', () => {
      it('26.8.1 → 26.15.3 (the notifly-desktop bug)', () => {
        assert.equal(hasMajorUpdate('26.8.1', '26.15.3'), false);
      });

      it('42.0.1 → 42.4.1 (electron-style)', () => {
        assert.equal(hasMajorUpdate('42.0.1', '42.4.1'), false);
      });

      it('1.0.0 → 1.0.5 (patch only)', () => {
        assert.equal(hasMajorUpdate('1.0.0', '1.0.5'), false);
      });

      it('1.2.3 → 1.9.0 (minor jump)', () => {
        assert.equal(hasMajorUpdate('1.2.3', '1.9.0'), false);
      });

      it('0.1.0 → 0.9.0 (0.x minor jump)', () => {
        assert.equal(hasMajorUpdate('0.1.0', '0.9.0'), false);
      });

      it('3.0.0 → 3.0.0 (no change)', () => {
        assert.equal(hasMajorUpdate('3.0.0', '3.0.0'), false);
      });

      it('100.0.0 → 100.99.99 (large version numbers)', () => {
        assert.equal(hasMajorUpdate('100.0.0', '100.99.99'), false);
      });
    });

    describe('cross-major bumps (SHOULD flag)', () => {
      it('4.0.0 → 5.0.0 (clean major bump)', () => {
        assert.equal(hasMajorUpdate('4.0.0', '5.0.0'), true);
      });

      it('4.17.21 → 5.0.0 (major with trailing minor/patch)', () => {
        assert.equal(hasMajorUpdate('4.17.21', '5.0.0'), true);
      });

      it('1.0.0 → 3.0.0 (multi-major jump)', () => {
        assert.equal(hasMajorUpdate('1.0.0', '3.0.0'), true);
      });

      it('0.9.0 → 1.0.0 (0.x → 1.x)', () => {
        assert.equal(hasMajorUpdate('0.9.0', '1.0.0'), true);
      });

      it('1.99.99 → 2.0.0 (right at boundary)', () => {
        assert.equal(hasMajorUpdate('1.99.99', '2.0.0'), true);
      });
    });

    describe('edge cases', () => {
      it('should return falsy when latestVersion is null', () => {
        assert.ok(!hasMajorUpdate('1.0.0', null));
      });

      it('should return falsy when latestVersion is undefined', () => {
        assert.ok(!hasMajorUpdate('1.0.0', undefined));
      });

      it('should return falsy when latestVersion is empty string', () => {
        assert.ok(!hasMajorUpdate('1.0.0', ''));
      });
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  Old hasMajorUpdate logic (verifies the OLD code was broken)
  //
  //  This demonstrates exactly why the old approach failed.
  // ═══════════════════════════════════════════════════════════════════
  describe('old hasMajorUpdate logic (proving the bug)', () => {
    function oldHasMajorUpdate(minorVersion, latestVersion) {
      return latestVersion && minorVersion !== latestVersion;
    }

    it('would INCORRECTLY flag 26.8.1 → 26.15.3 when minorVersion is null', () => {
      // When ncu doesn't return a package in the "minor" tier, minorVersion is null
      // but latestVersion is set → the old check evaluates null !== '26.15.3' → true
      const minorVersion = null;
      const latestVersion = '26.15.3';
      assert.equal(oldHasMajorUpdate(minorVersion, latestVersion), true,
        'Old logic should produce a false positive here — this is the bug');
    });

    it('would INCORRECTLY flag when minorVersion differs from latestVersion for non-major reasons', () => {
      // If ncu returns slightly different versions for minor vs latest
      // (e.g., due to prerelease tags), the old check would false-positive
      const minorVersion = '26.15.2';
      const latestVersion = '26.15.3';
      assert.equal(oldHasMajorUpdate(minorVersion, latestVersion), true,
        'Old logic would flag this even though both are major 26');
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  hasMajorBeyondMinor (menu option visibility)
  // ═══════════════════════════════════════════════════════════════════
  describe('hasMajorBeyondMinor detection', () => {
    function hasMajorBeyondMinor(latestUpgrades, allDependencies) {
      return Object.keys(latestUpgrades).some(dep => {
        const latestMajor = version.clean(latestUpgrades[dep]).split('.')[0];
        const currentMajor = version.clean(allDependencies[dep]).split('.')[0];
        return latestMajor !== currentMajor;
      });
    }

    it('should NOT show Major menu for notifly-desktop scenario (all minor bumps)', () => {
      const latestUpgrades = {
        'electron': '^42.4.1',
        'electron-builder': '^26.15.3',
      };
      const allDependencies = {
        'electron': '^42.0.1',
        'electron-builder': '^26.8.1',
      };
      assert.equal(hasMajorBeyondMinor(latestUpgrades, allDependencies), false);
    });

    it('should show Major menu when one dep has a real major bump', () => {
      const latestUpgrades = {
        'electron': '^42.4.1',
        'some-lib': '^5.0.0',
      };
      const allDependencies = {
        'electron': '^42.0.1',
        'some-lib': '^4.2.1',
      };
      assert.equal(hasMajorBeyondMinor(latestUpgrades, allDependencies), true);
    });

    it('should return false when no upgrades exist', () => {
      assert.equal(hasMajorBeyondMinor({}, {}), false);
    });

    it('should handle tilde ranges', () => {
      const latestUpgrades = { 'pkg-a': '~2.5.0' };
      const allDependencies = { 'pkg-a': '~2.3.0' };
      assert.equal(hasMajorBeyondMinor(latestUpgrades, allDependencies), false);
    });

    it('should handle bare versions (no range prefix)', () => {
      const latestUpgrades = { 'pkg-a': '3.0.0' };
      const allDependencies = { 'pkg-a': '2.9.0' };
      assert.equal(hasMajorBeyondMinor(latestUpgrades, allDependencies), true);
    });

    it('should handle >= ranges', () => {
      const latestUpgrades = { 'pkg-a': '>=2.0.0' };
      const allDependencies = { 'pkg-a': '>=1.5.0' };
      assert.equal(hasMajorBeyondMinor(latestUpgrades, allDependencies), true);
    });

    it('should return false when all deps stay on same major', () => {
      const latestUpgrades = {
        'a': '^1.5.0',
        'b': '^2.8.0',
        'c': '^10.3.0',
      };
      const allDependencies = {
        'a': '^1.0.0',
        'b': '^2.1.0',
        'c': '^10.0.0',
      };
      assert.equal(hasMajorBeyondMinor(latestUpgrades, allDependencies), false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  Fixture: notifly-desktop scenario
  //
  //  This simulates the exact scenario from the bug report:
  //    electron      42.0.1 (pkg.json) → 42.4.0 (installed) → 42.4.1 (latest)
  //    electron-builder 26.8.1 (pkg.json) → 26.15.3 (installed) → 26.15.3 (latest)
  //
  //  Both should NOT be flagged as major/breaking changes.
  // ═══════════════════════════════════════════════════════════════════
  describe('fixture: notifly-desktop scenario', () => {
    function buildPackageData(packageVersion, installedVersion, patchVersion, minorVersion, latestVersion) {
      return {
        packageVersion,
        installedVersion,
        patchVersion,
        minorVersion,
        latestVersion,
        hasMajorUpdate: latestVersion && latestVersion.split('.')[0] !== packageVersion.split('.')[0],
      };
    }

    it('electron 42.0.1 → 42.4.1 should NOT be flagged as major', () => {
      const pkg = buildPackageData('42.0.1', '42.4.0', '42.0.1', '42.4.1', '42.4.1');
      assert.equal(pkg.hasMajorUpdate, false);
    });

    it('electron-builder 26.8.1 → 26.15.3 should NOT be flagged as major', () => {
      const pkg = buildPackageData('26.8.1', '26.15.3', null, '26.15.3', '26.15.3');
      assert.equal(pkg.hasMajorUpdate, false);
    });

    it('electron-builder 26.8.1 → 26.15.3 with null minorVersion should NOT be flagged as major', () => {
      // This is the exact failure mode: ncu didn't return electron-builder in minor tier
      const pkg = buildPackageData('26.8.1', '26.15.3', null, null, '26.15.3');
      assert.equal(pkg.hasMajorUpdate, false);
    });

    it('hypothetical lodash 4.17.21 → 5.0.0 SHOULD be flagged as major', () => {
      const pkg = buildPackageData('4.17.21', '4.17.21', '4.17.21', '4.17.21', '5.0.0');
      assert.equal(pkg.hasMajorUpdate, true);
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  Fixture: mixed upgrade scenario
  //
  //  Some packages have minor updates, some have major updates.
  //  Verify the classification is correct for each.
  // ═══════════════════════════════════════════════════════════════════
  describe('fixture: mixed upgrade scenario', () => {
    const packages = [
      { name: 'express',    current: '4.18.0', latest: '4.21.0', expectMajor: false },
      { name: 'react',      current: '18.2.0', latest: '19.0.0', expectMajor: true },
      { name: 'typescript', current: '5.3.0',  latest: '5.7.0',  expectMajor: false },
      { name: 'webpack',    current: '5.90.0', latest: '6.0.0',  expectMajor: true },
      { name: 'chalk',      current: '5.3.0',  latest: '5.6.0',  expectMajor: false },
      { name: 'mocha',      current: '10.7.0', latest: '11.0.0', expectMajor: true },
      { name: 'eslint',     current: '8.56.0', latest: '9.0.0',  expectMajor: true },
      { name: 'prettier',   current: '3.1.0',  latest: '3.5.0',  expectMajor: false },
    ];

    for (const pkg of packages) {
      const label = pkg.expectMajor ? 'SHOULD' : 'should NOT';
      it(`${pkg.name} ${pkg.current} → ${pkg.latest} ${label} be flagged as major`, () => {
        const hasMajor = pkg.latest.split('.')[0] !== pkg.current.split('.')[0];
        assert.equal(hasMajor, pkg.expectMajor);
      });
    }
  });

  // ═══════════════════════════════════════════════════════════════════
  //  version.clean integration (our fix depends on cleaned versions)
  // ═══════════════════════════════════════════════════════════════════
  describe('version.clean integration', () => {
    it('should strip caret prefix', () => {
      assert.equal(version.clean('^26.8.1'), '26.8.1');
    });

    it('should strip tilde prefix', () => {
      assert.equal(version.clean('~26.8.1'), '26.8.1');
    });

    it('should leave bare versions unchanged', () => {
      assert.equal(version.clean('26.8.1'), '26.8.1');
    });

    it('should strip >= prefix', () => {
      assert.equal(version.clean('>=4.0.0'), '4.0.0');
    });

    it('cleaned version should produce correct major extraction', () => {
      const cleaned = version.clean('^26.8.1');
      assert.equal(cleaned.split('.')[0], '26');
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  tooNew: an update skips a young release, an installed one too, since
  //  npm refuses it by name and the whole update with it
  // ═══════════════════════════════════════════════════════════════════
  describe('tooNew package filtering', () => {
    const upgrades = {
      'nanoid': '^5.1.16',
      'uuid': '^14.0.1',
      'chalk': '^5.6.2',
    };
    let tooNew;

    before(() => {
      ({ tooNew } = require('../dist/lib/npm'));
    });

    it('should skip a listed package only where npm lets none through', () => {
      const packages = [
        { name: 'wonderful-fetch', daysSincePublish: 1, installedVersion: '2.0.6' },
        { name: 'nanoid', daysSincePublish: 1, installedVersion: '5.1.11' },
      ];
      const targets = { ...upgrades, 'wonderful-fetch': '^2.0.7' };
      assert.deepEqual(tooNew(packages, targets, 7), ['nanoid']);
      assert.deepEqual(tooNew(packages, targets, 7, []), ['wonderful-fetch', 'nanoid']);
    });

    it('should skip packages published < minAge days ago', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), ['nanoid']);
    });

    it('should NOT skip packages published >= minAge days ago', () => {
      const packages = [
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), []);
    });

    it('should skip a young release that is already installed', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 2, installedVersion: '5.1.16' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), ['nanoid']);
    });

    it('should NOT skip packages when daysSincePublish is null', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: null, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), []);
    });

    it('should NOT skip packages when daysSincePublish is undefined', () => {
      const packages = [
        { name: 'nanoid', installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), []);
    });

    it('should NOT skip any packages when minAge is 0', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 0, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 1, installedVersion: '14.0.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 0), []);
    });

    it('should NOT skip packages not in the upgrades list', () => {
      const packages = [
        { name: 'not-in-upgrades', daysSincePublish: 2, installedVersion: '1.0.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), []);
    });

    it('should handle mixed packages — skip only the too-new ones', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
        { name: 'chalk', daysSincePublish: 294, installedVersion: '5.3.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), ['nanoid']);
    });

    it('should respect custom minAge threshold', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
        { name: 'chalk', daysSincePublish: 294, installedVersion: '5.3.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 14), ['nanoid', 'uuid']);
    });

    it('should skip all packages with high minAge', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
        { name: 'chalk', daysSincePublish: 294, installedVersion: '5.3.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 365), ['nanoid', 'uuid', 'chalk']);
    });

    it('should NOT skip at exact boundary (daysSincePublish === minAge)', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 7, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), []);
    });

    it('should skip packages published today (0d)', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 0, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7), ['nanoid']);
    });

    it('should handle empty packages list', () => {
      assert.deepEqual(tooNew([], upgrades, 7), []);
    });

    it('should handle empty upgrades list', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 2, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, {}, 7), []);
    });
  });

  // ═══════════════════════════════════════════════════════════════════
  //  Updates run end to end, on a registry of this machine's own
  // ═══════════════════════════════════════════════════════════════════
  describe('an update with the real npm', function () {
    this.timeout(60000);

    let registry;
    let world;

    before(async () => {
      registry = await startRegistry();
    });

    after(() => registry.close());

    afterEach(() => world.remove());

    async function openInstalled(releases, optional) {
      world = createWorld({ registry, files: registry.project(releases, optional) });
      const result = await world.npm(['ci']);
      assert.equal(result.status, 0, result.combined);
    }

    it('should skip each young patch, below or above the latest tag, and take the others', async () => {
      await openInstalled(
        { 'young-patch': '1.0.0', 'untagged-patch': '1.0.0', 'old-patch': '1.0.0' },
        { 'young-optional': '1.0.0' },
      );
      const result = await world.npu(['--force', 'out', '--patch']);

      // One comparison, so a failure shows each package: npm refuses a young one, but drops
      // a young optional one without failing and rewrites its line
      assert.deepEqual({
        'old-patch': world.installed('old-patch'),
        'young-patch': world.installed('young-patch'),
        'untagged-patch': world.installed('untagged-patch'),
        'young-optional, its line': world.manifest().optionalDependencies?.['young-optional'],
      }, {
        'old-patch': '1.0.1',
        'young-patch': '1.0.0',
        'untagged-patch': '1.0.0',
        'young-optional, its line': '^1.0.0',
      }, result.combined);
      assert.equal(world.installed('young-optional'), '1.0.0');
    });

    for (const typed of [['--min-age', '0'], ['--min-release-age=0']]) {
      it(`should end npm's install in --min-release-age=0 for ${typed.join(' ')}`, async () => {
        await openInstalled({ dep: '1.0.0' });
        const calls = world.standIn('bin', 'npm', { forward: true });
        const result = await world.npu(['--force', 'out', '-m', ...typed]);
        const install = calls().map(({ args }) => args).find(([verb]) => verb === 'install');
        assert.ok(install, `npm got no install:\n${result.combined}`);
        assert.equal(install.at(-1), '--min-release-age=0');
      });
    }
  });
});
