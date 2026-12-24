// Libraries
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createWorld, start } = require('./fixtures/world');

const ROOT = path.join(__dirname, '..');

describe('action (the step a CI job adds)', function () {
  this.timeout(60000);

  let world;
  let githubEnv;

  beforeEach(() => {
    world = createWorld({ files: { 'github-env': 'EARLIER=kept\n', 'socket/sfw': 'the program\n' } });
    githubEnv = path.join(world.project, 'github-env');
  });

  afterEach(() => world.remove());

  async function runAction(variables) {
    const result = await start(process.execPath, [path.join('src', 'action.js')], {
      cwd: ROOT,
      env: { ...world.env, GITHUB_ENV: githubEnv, ...variables },
    });
    assert.strictEqual(result.status, 0, result.combined);
  }

  it('should add the path of age.js to the environment of the later steps', async () => {
    // A runner sets RUNNER_OS itself, and an undefined variable is left out of the child's
    await runAction({ RUNNER_OS: undefined });

    const [earlier, line, ...rest] = fs.readFileSync(githubEnv, 'utf8').trimEnd().split(/\r?\n/);
    assert.strictEqual(earlier, 'EARLIER=kept');
    assert.match(line, /^NPU_AGE=/);
    assert.deepStrictEqual(rest, []);
    assert.strictEqual(require(line.slice('NPU_AGE='.length)).MIN_AGE_DAYS, 7);
  });

  it('should put a copy of Socket\'s program named sfw.exe beside it on Windows', async () => {
    const socket = path.join(world.project, 'socket');
    await runAction({ RUNNER_OS: 'Windows', SFW_PATH: path.join(socket, 'sfw') });

    assert.strictEqual(fs.readFileSync(path.join(socket, 'sfw.exe'), 'utf8'), 'the program\n');
    assert.match(fs.readFileSync(githubEnv, 'utf8'), /^NPU_AGE=/m);
  });
});
