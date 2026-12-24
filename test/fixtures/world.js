// Libraries
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const BIN = path.join(__dirname, '..', '..', 'bin', 'node-power-user');

/**
 * Run a program to its end. Async, since a registry in this process has to answer meanwhile.
 * `stdin: 'pipe'` gives it a pipe that stays open. One still running after 20 seconds is
 * `hung`: its pipe is closed then, so a program that waits for that ends too.
 */
function start(program, args, { stdin = 'ignore', ...options }) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { ...options, stdio: [stdin, 'pipe', 'pipe'] });
    const result = { stdout: '', stderr: '', hung: false };
    const timer = stdin === 'pipe' && setTimeout(() => {
      result.hung = true;
      child.stdin.end();
    }, 20000);

    for (const name of ['stdout', 'stderr']) {
      child[name].setEncoding('utf8').on('data', (text) => { result[name] += text; });
    }
    child.on('error', reject);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ ...result, status, combined: `${result.stdout}${result.stderr}` });
    });
  });
}

// npm 11.10 and newer is told the wait as an age, an older npm as a date
function holdsWait(env) {
  return env.npm_config_min_release_age === '7' || Boolean(env.npm_config_before);
}

// npm hands its children its whole config, and a guard may stand before npm on PATH.
// So a case gets neither: npm settings of its own, and the npm of the Node that runs it.
function environment(root, registry) {
  const inherited = Object.entries(process.env).filter(([key]) => !/^(npm_.*|path)$/i.test(key));

  return {
    ...Object.fromEntries(inherited),
    PATH: [path.join(root, 'bin'), path.dirname(process.execPath), process.env.PATH].join(path.delimiter),
    npm_config_registry: registry?.url,
    npm_config_cache: path.join(root, 'cache'),
    npm_config_userconfig: path.join(root, 'npmrc'),
    npm_config_prefix: path.join(root, 'global'),
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
  };
}

// The body of every stand-in program: note the call, then end or hand it on
function playStandIn({ name, calls, code, forward, fails, readsStdin }) {
  const args = process.argv.slice(2);
  fs.appendFileSync(calls, `${JSON.stringify({ args, env: process.env })}\n`);

  // npu asks sfw for its version, and takes no answer for a missing program
  if (args[0] === '--version' && !forward) {
    console.log('1.0.0');
    return;
  }

  process.exitCode = code;

  if (readsStdin) {
    process.stdin.resume();
  }

  if (forward && args[0] !== fails) {
    const own = path.dirname(calls);
    const PATH = process.env.PATH.split(path.delimiter).filter((folder) => folder !== own).join(path.delimiter);
    const line = [name, ...args.map((arg) => JSON.stringify(arg))].join(' ');
    process.exitCode = spawnSync(line, { shell: true, stdio: 'inherit', env: { ...process.env, PATH } }).status;
  }
}

/**
 * A folder of a case's own: a project in it, and an environment whose npm settings,
 * cache and global folder are in it too. `files` are the project's, by their paths, and
 * `settings` the text of the person's own npm file, which is ~/.npmrc outside a test.
 */
function createWorld({ registry, files, settings = '' }) {
  // The real path, as npm prints it: the temp folder's own name is a link on a Mac
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'npu-world-')));
  const project = path.join(root, 'project');
  const env = environment(root, registry);

  // npx fails where npm's global folder is missing: on Windows, and on npm 10.8 its lib
  fs.mkdirSync(path.join(env.npm_config_prefix, 'lib'), { recursive: true });

  function write(file, content) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2), { mode: 0o755 });
    return target;
  }

  const read = (file) => JSON.parse(fs.readFileSync(path.join(project, file), 'utf8'));

  fs.writeFileSync(env.npm_config_userconfig, settings);
  for (const [file, content] of Object.entries(files)) {
    write(path.join('project', file), content);
  }

  // The real npm. A shell starts it, since on Windows it is a .cmd file.
  const npm = (args, extra) => start(`npm ${args.join(' ')}`, [], { cwd: project, env: { ...env, ...extra }, shell: true });

  return {
    root,
    project,
    env,
    npm,

    npu: (args, cwd = project) => start(process.execPath, [BIN, ...args], { cwd, env }),

    // Skip a case on an npm that reads no min-release-age-exclude list. mocha prints no
    // reason for a skip, so the title carries it.
    async needsList(context) {
      const version = (await npm(['--version'])).stdout.trim();
      const [major, minor] = version.split('.').map(Number);
      if (major < 11 || (major === 11 && minor < 17)) {
        context.test.title += ` (skipped: npm ${version} reads no list)`;
        context.skip();
      }
    },

    manifest: () => read('package.json'),
    write: (file, content) => write(path.join('project', file), content),

    // The version the project's lock file names, and the one on disk
    locked: (name) => read('package-lock.json').packages[`node_modules/${name}`].version,
    installed: (name, folder = '.') => read(path.join(folder, 'node_modules', name, 'package.json')).version,

    /**
     * Put a stand-in program in a folder of the world. It exits with `code`, or with `forward`
     * hands each call to the next program of its name on PATH, but for the verb `fails`.
     * With `readsStdin` it ends only once its stdin does. Returns a reader of its calls.
     */
    standIn(folder, name, { code = 0, forward = false, fails, readsStdin = false } = {}) {
      const calls = write(path.join(folder, `${name}.calls`), '');
      const options = JSON.stringify({ name, calls, code, forward, fails, readsStdin });
      write(path.join(folder, name), `#!/usr/bin/env node\nrequire(${JSON.stringify(__filename)}).playStandIn(${options});\n`);
      write(path.join(folder, `${name}.cmd`), `@node "%~dp0${name}" %*\r\n`);

      return () => fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    },

    remove: () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }),
  };
}

module.exports = { createWorld, holdsWait, playStandIn, start };
