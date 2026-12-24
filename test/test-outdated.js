const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { startRegistry } = require('./fixtures/registry');
const { createWorld } = require('./fixtures/world');

describe('outdated command', () => {
  // ═══════════════════════════════════════════════════════════════════
  //  isMajorUpdate: the ⚠ of the table, and the menu's "Major" line
  // ═══════════════════════════════════════════════════════════════════
  describe('isMajorUpdate()', () => {
    const { isMajorUpdate } = require('../dist/lib/npm');

    for (const [current, latest] of [
      ['26.8.1', '26.15.3'],
      ['0.1.0', '0.9.0'],
      ['100.0.0', '100.99.99'],
      ['3.0.0', '3.0.0'],
      ['^42.0.1', '^42.4.1'],
      ['~2.3.0', '~2.5.0'],
    ]) {
      it(`should not call ${current} → ${latest} one`, () => {
        assert.strictEqual(isMajorUpdate(current, latest), false);
      });
    }

    for (const [current, latest] of [
      ['4.17.21', '5.0.0'],
      ['1.0.0', '3.0.0'],
      ['0.9.0', '1.0.0'],
      ['9.0.0', '10.0.0'],
      ['^4.2.1', '^5.0.0'],
      ['>=1.5.0', '>=2.0.0'],
    ]) {
      it(`should call ${current} → ${latest} one`, () => {
        assert.strictEqual(isMajorUpdate(current, latest), true);
      });
    }

    it('should not call it one when there is no latest version', () => {
      assert.strictEqual(isMajorUpdate('1.0.0', null), false);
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

    it('should not skip a package that npm lets through', () => {
      const packages = [
        { name: 'wonderful-fetch', daysSincePublish: 1, installedVersion: '2.0.6' },
        { name: 'nanoid', daysSincePublish: 1, installedVersion: '5.1.11' },
      ];
      const targets = { ...upgrades, 'wonderful-fetch': '^2.0.7' };
      assert.deepEqual(tooNew(packages, targets, 7, ['wonderful-*']), ['nanoid']);
    });

    it('should skip packages published < minAge days ago', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), ['nanoid']);
    });

    it('should NOT skip packages published >= minAge days ago', () => {
      const packages = [
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), []);
    });

    it('should skip a young release that is already installed', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 2, installedVersion: '5.1.16' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), ['nanoid']);
    });

    it('should NOT skip packages when daysSincePublish is null', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: null, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), []);
    });

    it('should NOT skip packages when daysSincePublish is undefined', () => {
      const packages = [
        { name: 'nanoid', installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), []);
    });

    it('should NOT skip any packages when minAge is 0', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 0, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 1, installedVersion: '14.0.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 0, []), []);
    });

    it('should NOT skip packages not in the upgrades list', () => {
      const packages = [
        { name: 'not-in-upgrades', daysSincePublish: 2, installedVersion: '1.0.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), []);
    });

    it('should handle mixed packages — skip only the too-new ones', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
        { name: 'chalk', daysSincePublish: 294, installedVersion: '5.3.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), ['nanoid']);
    });

    it('should respect custom minAge threshold', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
        { name: 'chalk', daysSincePublish: 294, installedVersion: '5.3.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 14, []), ['nanoid', 'uuid']);
    });

    it('should skip all packages with high minAge', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 5, installedVersion: '5.1.11' },
        { name: 'uuid', daysSincePublish: 9, installedVersion: '14.0.0' },
        { name: 'chalk', daysSincePublish: 294, installedVersion: '5.3.0' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 365, []), ['nanoid', 'uuid', 'chalk']);
    });

    it('should NOT skip at exact boundary (daysSincePublish === minAge)', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 7, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), []);
    });

    it('should skip packages published today (0d)', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 0, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, upgrades, 7, []), ['nanoid']);
    });

    it('should handle empty packages list', () => {
      assert.deepEqual(tooNew([], upgrades, 7, []), []);
    });

    it('should handle empty upgrades list', () => {
      const packages = [
        { name: 'nanoid', daysSincePublish: 2, installedVersion: '5.1.11' },
      ];
      assert.deepEqual(tooNew(packages, {}, 7, []), []);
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

    async function openInstalled(releases, optional, settings) {
      world = createWorld({ registry, files: registry.project(releases, optional), settings });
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

    it('should take a young patch that the person\'s own npm settings name', async function () {
      await openInstalled({ 'young-patch': '1.0.0' }, {}, 'min-release-age-exclude[]=other\nmin-release-age-exclude[]=young-*\n');
      await world.needsList(this);
      const result = await world.npu(['--force', 'out', '--patch']);
      assert.strictEqual(world.installed('young-patch'), '1.0.1', result.combined);
    });

    it('should run in a workspace folder, and read the list of the root there', async function () {
      world = createWorld({
        registry,
        files: {
          'package.json': { name: 'root', private: true, workspaces: ['packages/*'] },
          '.npmrc': 'min-release-age-exclude=other, young-patch\n',
          'packages/one/package.json': { name: 'one', version: '1.0.0', dependencies: { 'young-patch': '1.0.0' } },
        },
      });
      await world.needsList(this);
      const result = await world.npu(['--force', 'out', '--patch'], path.join(world.project, 'packages', 'one'));
      assert.strictEqual(world.installed('young-patch'), '1.0.1', result.combined);
      assert.strictEqual(result.status, 0, result.combined);
    });

    it('should sync a workspace folder whose copy is behind at the root', async () => {
      const member = (range) => ({ name: 'one', version: '1.0.0', dependencies: { 'old-patch': range } });
      world = createWorld({
        registry,
        files: { 'package.json': { name: 'root', private: true, workspaces: ['packages/*'] }, 'packages/one/package.json': member('1.0.0') },
      });
      await world.npm(['install']);
      world.write('packages/one/package.json', member('^1.0.1'));
      const result = await world.npu(['--force', 'out', '--sync'], path.join(world.project, 'packages', 'one'));
      assert.strictEqual(world.installed('old-patch'), '1.0.1', result.combined);
      assert.strictEqual(result.status, 0, result.combined);
    });

    // Each way npu out installs, on a project that needs it
    const FAILURES = {
      '--patch': () => {},
      '--sync': () => world.write('package.json', { ...world.manifest(), dependencies: { 'old-patch': '^1.0.1' } }),
      '--heal': () => fs.rmSync(path.join(world.project, 'node_modules', 'old-patch'), { recursive: true }),
    };

    for (const [flag, prepare] of Object.entries(FAILURES)) {
      it(`should end ${flag} with npm's exit code when its install fails`, async () => {
        await openInstalled({ 'old-patch': '1.0.0' });
        prepare();
        const calls = world.standIn('bin', 'npm', { forward: true, fails: 'install', code: 7 });
        const result = await world.npu(['--force', 'out', flag]);
        assert.ok(calls().some(({ args }) => args[0] === 'install'), `npm got no install:\n${result.combined}`);
        assert.strictEqual(result.status, 7, result.combined);
      });

      it(`should end ${flag} in 1 when npm says it worked and nothing landed`, async () => {
        await openInstalled({ 'old-patch': '1.0.0' });
        prepare();
        world.standIn('bin', 'npm', { forward: true, fails: 'install', code: 0 });
        const result = await world.npu(['--force', 'out', flag]);
        assert.strictEqual(result.status, 1, result.combined);
      });
    }

    it('should end in 0 beside an optional package made for another system', async () => {
      await openInstalled({ 'old-patch': '1.0.0' }, { 'other-system': '1.0.0' });
      const result = await world.npu(['--force', 'out', '--patch']);
      assert.strictEqual(world.installed('old-patch'), '1.0.1', result.combined);
      assert.strictEqual(result.status, 0, result.combined);
    });

    // A folder's write bit stops nobody on Windows
    (process.platform === 'win32' ? it.skip : it)('should restore package.json and say why when it cannot start the install', async () => {
      await openInstalled({ 'old-patch': '1.0.0' });
      const before = world.manifest();
      const modules = path.join(world.project, 'node_modules');
      fs.chmodSync(modules, 0o555);
      const result = await world.npu(['--force', 'out', '--patch']);
      fs.chmodSync(modules, 0o755);
      assert.deepStrictEqual(world.manifest(), before);
      assert.strictEqual(result.status, 1, result.combined);
      assert.match(result.combined, /permission denied/);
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
