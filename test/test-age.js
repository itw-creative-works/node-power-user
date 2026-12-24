// Libraries
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { startRegistry } = require('./fixtures/registry');
const { createWorld, holdsWait, start } = require('./fixtures/world');

const SRC = path.join(__dirname, '..', 'src');

// A package.json that takes any 1.x of each package
function wanting(...names) {
  return { name: 'project', version: '1.0.0', dependencies: Object.fromEntries(names.map((name) => [name, '^1.0.0'])) };
}

describe('lib/age (the 7 day wait)', function () {
  this.timeout(60000);

  let registry;
  let world;

  before(async () => {
    registry = await startRegistry();
  });

  after(() => registry.close());

  function open(files, settings) {
    world = createWorld({ registry, files, settings });
  }

  // --force drops Socket alone, so these run on a machine without it
  async function npu(args, cwd) {
    const result = await world.npu(['--force', ...args], cwd);
    assert.strictEqual(result.status, 0, result.combined);
    return result;
  }

  describe('an install', () => {
    afterEach(() => world.remove());

    it('should take the newest release that is 7 days old', async () => {
      open({ 'package.json': wanting('dep') });
      await npu(['install']);
      assert.strictEqual(world.locked('dep'), '1.0.0');
    });

    it('should hold the wait for what a package brings along', async () => {
      open({ 'package.json': wanting('parent') });
      await npu(['install']);
      assert.strictEqual(world.locked('dep'), '1.0.0');
    });

    it('should hold it for npm update', async () => {
      open(registry.project({ dep: '1.0.0' }));
      await world.npm(['ci']);
      await npu(['npm', 'update']);
      assert.strictEqual(world.installed('dep'), '1.0.0');
    });

    it('should hold it for a package npx downloads', async () => {
      open({ 'package.json': wanting() });
      const result = await npu(['npx', 'tool']);
      assert.match(result.stdout, /ran tool 1\.0\.0/);
    });

    it('should make a package wait that no npm settings name', async () => {
      open({ 'package.json': wanting('wonderful-fetch') });
      await npu(['install']);
      assert.strictEqual(world.installed('wonderful-fetch'), '1.0.0');
    });

    it('should take a package that the person\'s own npm settings name, on its first day', async function () {
      open({ 'package.json': wanting('dep') }, 'min-release-age-exclude[]=dep\n');
      await world.needsList(this);
      await npu(['install']);
      assert.strictEqual(world.installed('dep'), '1.1.0');
    });

    it('should take a package that the project\'s .npmrc names, on its first day', async function () {
      open({ 'package.json': wanting('dep'), '.npmrc': 'min-release-age-exclude[]=dep\n' });
      await world.needsList(this);
      await npu(['install']);
      assert.strictEqual(world.installed('dep'), '1.1.0');
    });

    it('should not let a project turn the wait off', async () => {
      open({ 'package.json': wanting('dep'), '.npmrc': 'min-release-age=0\n' });
      await npu(['install']);
      assert.strictEqual(world.locked('dep'), '1.0.0');
    });

    it('should let a typed --min-release-age=0 win', async () => {
      open({ 'package.json': wanting('dep') });
      await npu(['install', '--min-release-age=0']);
      assert.strictEqual(world.locked('dep'), '1.1.0');
    });

    it('should let one typed among npx\'s own flags win', async () => {
      open({ 'package.json': wanting() });
      const result = await npu(['npx', '-p', 'tool', '--min-release-age=0', 'tool']);
      assert.match(result.stdout, /ran tool 1\.1\.0/);
    });

    it('should let a typed --before win', async () => {
      open({ 'package.json': wanting('dep') });
      await npu(['install', `--before=${new Date().toISOString().slice(0, 10)}`]);
      assert.strictEqual(world.locked('dep'), '1.1.0');
    });

    it('should name the way out when npm refuses a release for its age', async () => {
      open({ 'package.json': wanting() });
      const result = await world.npu(['--force', 'install', 'dep@1.1.0']);
      assert.notStrictEqual(result.status, 0, result.combined);
      assert.match(result.combined, /under 7 days old.*--min-release-age=0/);
    });

    it('should leave the installed copy in place when npm refuses the new one', async () => {
      open(registry.project({ dep: '1.0.0' }));
      await world.npm(['ci']);
      const result = await world.npu(['--force', 'install', 'dep@1.1.0']);
      assert.notStrictEqual(result.status, 0, result.combined);
      assert.strictEqual(world.installed('dep'), '1.0.0');
    });

    it('should leave it in place when a dry run installs nothing', async () => {
      open(registry.project({ dep: '1.0.0' }));
      await world.npm(['ci']);
      await npu(['install', 'dep@1.1.0', '--dry-run', '--min-release-age=0']);
      assert.strictEqual(world.installed('dep'), '1.0.0');
    });

    // Read as a package's name, that path is `../`, which is the project's own folder
    it('should install a scoped package from a folder beside the project, and keep the project', async () => {
      open({
        'package.json': wanting(),
        'notes.txt': 'the project\'s own',
        '../@scope/package/package.json': { name: '@scope/package', version: '1.0.0' },
      });
      const result = await world.npu(['--force', 'install', '../@scope/package']);
      assert.ok(fs.existsSync(path.join(world.project, 'notes.txt')), `the project is gone:\n${result.combined}`);
      assert.strictEqual(result.status, 0, result.combined);
      assert.strictEqual(world.installed('@scope/package'), '1.0.0');
    });

    it('should touch the folder of a typed -C alone', async () => {
      const files = registry.project({ dep: '1.0.0' });
      const inSub = Object.entries(files).map(([file, content]) => [`sub/${file}`, content]);
      open({ ...files, ...Object.fromEntries(inSub) });
      await world.npm(['ci']);
      await world.npm(['ci', '-C', 'sub']);
      await npu(['install', '-C', 'sub', 'dep@1.1.0', '--min-release-age=0']);
      assert.strictEqual(world.installed('dep', 'sub'), '1.1.0');
      assert.strictEqual(world.installed('dep'), '1.0.0');
    });

    it('should hold the wait on the real npm in the form an older npm gets', async () => {
      const { ageEnv } = require('../dist/lib/age');
      open({ 'package.json': wanting('dep') });
      const { env } = ageEnv({ version: '10.9.9', args: ['install'], now: Date.now() });
      const result = await world.npm(['install'], env);
      assert.strictEqual(result.status, 0, result.combined);
      assert.strictEqual(world.locked('dep'), '1.0.0');
    });
  });

  describe('ageEnv()', () => {
    const now = Date.parse('2026-06-29T12:00:00Z');
    let ageEnv;

    before(() => {
      ({ ageEnv } = require('../dist/lib/age'));
    });

    // A list in the environment would replace the one in the person's own settings
    it('should give npm 11.17 the age alone', () => {
      const { env, note } = ageEnv({ version: '11.17.0', args: ['install'], now });
      assert.deepStrictEqual(env, { npm_config_min_release_age: '7' });
      assert.ok(!note, note);
    });

    function assertNoted(note, version) {
      assert.ok(note.includes(`npm ${version} reads no min-release-age-exclude list`), note);
      assert.ok(note.includes('npm install -g npm@11'), note);
    }

    it('should give npm 11.10 to 11.16 the age, and say that every package waits', () => {
      for (const version of ['11.16.0', '11.10.0']) {
        const { env, note } = ageEnv({ version, args: ['install'], now });
        assert.deepStrictEqual(env, { npm_config_min_release_age: '7' }, version);
        assertNoted(note, version);
      }
    });

    it('should give a still older npm the date, and say that every package waits', () => {
      for (const version of ['11.9.0', '10.9.9']) {
        const { env, note } = ageEnv({ version, args: ['install'], now });
        assert.deepStrictEqual(Object.keys(env), ['npm_config_before'], version);
        assert.strictEqual(new Date(env.npm_config_before).toISOString(), '2026-06-22T12:00:00.000Z', version);
        assertNoted(note, version);
      }
    });

    it('should give an older npm no date when --min-release-age=0 is typed', () => {
      const { env } = ageEnv({ version: '10.9.9', args: ['install', '--min-release-age=0'], now });
      assert.equal(env.npm_config_before, undefined);
    });
  });

  // A version is picked when the lock is made, and there it waited
  describe('the lock file', () => {
    afterEach(() => world.remove());

    for (const args of [['npm', 'ci'], ['install']]) {
      it(`should install what the lock names with npu ${args.join(' ')}, however young`, async () => {
        open(registry.project({ dep: '1.1.0' }));
        await npu(args);
        assert.strictEqual(world.installed('dep'), '1.1.0');
      });
    }
  });

  describe('started as a program', () => {
    afterEach(() => world.remove());

    // From a copy of src/ with no node_modules above it, as a runner has it
    async function runProgram(args, { stdin, ...sfw } = {}) {
      const calls = world.standIn('bin', 'sfw', sfw);
      fs.cpSync(SRC, path.join(world.root, 'src'), { recursive: true });
      const program = path.join(world.root, 'src', 'lib', 'age.js');
      const result = await start(process.execPath, [program, ...args], { cwd: world.project, env: world.env, stdin });
      return { ...result, calls: calls() };
    }

    it('should hand npm to Socket with the wait, and exit with its code', async () => {
      open({ 'package.json': wanting('dep') });
      const { status, combined, calls } = await runProgram(['npm', 'install'], { code: 7 });
      assert.strictEqual(calls.length, 1, combined);
      assert.deepStrictEqual(calls[0].args, [process.platform === 'win32' ? 'npm.cmd' : 'npm', 'install']);
      assert.ok(holdsWait(calls[0].env), 'no wait in the environment');
      assert.strictEqual(status, 7, combined);
    });

    it('should hand on a command that is not npm', async () => {
      open({ 'package.json': wanting() });
      const { status, combined, calls } = await runProgram(['node', 'build.js', 'install']);
      assert.strictEqual(status, 0, combined);
      assert.deepStrictEqual(calls.map(({ args }) => args), [['node', 'build.js', 'install']]);
      assert.ok(holdsWait(calls[0].env), 'no wait in the environment');
    });

    // Socket's program waits for its stdin to end, so the stand-in does here
    it('should end when its own stdin is a pipe that never closes', async () => {
      open({ 'package.json': wanting('dep') });
      const { hung, status, combined, calls } = await runProgram(['npm', 'install'], { stdin: 'pipe', readsStdin: true });
      assert.strictEqual(calls.length, 1, combined);
      assert.ok(!hung, 'it waited for the pipe to close');
      assert.strictEqual(status, 0, combined);
    });
  });
});
