// Libraries
const crypto = require('crypto');
const http = require('http');
const zlib = require('zlib');

const DAY = 24 * 60 * 60 * 1000;
const OLD_AND_NEW = { '1.0.0': { age: 60 }, '1.1.0': { age: 1 } };
const YOUNG_PATCH = { '1.0.0': { age: 60 }, '1.0.1': { age: 1 }, '2.0.0': { age: 30 } };

// `age` is the days since a release was published. `os` is npm's own field.
// The tag `latest` names the release marked so, else a package's last entry.
const PACKAGES = {
  'dep': OLD_AND_NEW,
  'wonderful-fetch': OLD_AND_NEW,
  'tool': OLD_AND_NEW,
  'parent': { '1.0.0': { age: 60, dependencies: { dep: '^1.0.0' } } },
  'young-patch': YOUNG_PATCH,
  'young-optional': YOUNG_PATCH,
  'untagged-patch': { '1.0.0': { age: 60, latest: true }, '1.0.1': { age: 1 } },
  'old-patch': { '1.0.0': { age: 60 }, '1.0.1': { age: 30 } },
  'other-system': { '1.0.0': { age: 60, os: ['none'] }, '1.0.1': { age: 30, os: ['none'] } },
};

// A package's .tgz, in the ustar form npm reads
function pack(files) {
  const blocks = Object.entries(files).map(([name, text]) => {
    const body = Buffer.from(text);
    const head = Buffer.alloc(512);
    head.write(`package/${name}`, 0);
    head.write('0000755\0' + '0000000\0' + '0000000\0', 100);
    head.write(`${body.length.toString(8).padStart(11, '0')}\0` + '00000000000\0', 124);
    head.write('        ' + '0', 148);
    head.write('ustar\0' + '00', 257);
    const sum = head.reduce((total, byte) => total + byte, 0);
    head.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    return Buffer.concat([head, body, Buffer.alloc(-body.length & 511)]);
  });

  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

function build(name, version, release) {
  const manifest = { name, version, bin: 'cli.js', dependencies: release.dependencies, os: release.os };
  const file = pack({
    'package.json': JSON.stringify(manifest),
    'cli.js': `#!/usr/bin/env node\nconsole.log('ran ${name} ${version}');\n`,
  });
  const integrity = `sha512-${crypto.createHash('sha512').update(file).digest('base64')}`;

  return { ...release, manifest, file, integrity };
}

// Start a registry on this machine. Every date counts back from the start.
async function startRegistry() {
  const now = Date.now();
  const packages = Object.fromEntries(Object.entries(PACKAGES).map(([name, releases]) => [
    name,
    Object.fromEntries(Object.entries(releases).map(([version, release]) => [version, build(name, version, release)])),
  ]));
  const server = http.createServer(answer);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;

  function dist(name, version) {
    return { tarball: `${url}${name}/-/${name}-${version}.tgz`, integrity: packages[name][version].integrity };
  }

  function document(name) {
    const releases = Object.entries(packages[name]);
    const [latest] = releases.find(([, release]) => release.latest) || releases.at(-1);
    return {
      name,
      'dist-tags': { latest },
      versions: Object.fromEntries(releases.map(([version, { manifest }]) => [version, { ...manifest, dist: dist(name, version) }])),
      time: Object.fromEntries(releases.map(([version, { age }]) => [version, new Date(now - age * DAY).toISOString()])),
    };
  }

  function answer(req, res) {
    const [, name, version] = /^\/([^/?]+)(?:\/-\/\1-(.+)\.tgz)?$/.exec(req.url) || [];
    const release = packages[name]?.[version];

    if (!packages[name] || (version && !release)) {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{}');
      return;
    }

    if (!version) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(document(name)));
      return;
    }

    res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(release.file);
  }

  return {
    url,

    // The package.json and package-lock.json of a project on these releases, as npm writes them
    project(wanted, optional = {}) {
      const ranges = (releases) => Object.fromEntries(Object.keys(releases).map((name) => [name, '^1.0.0']));
      const root = { name: 'project', version: '1.0.0', dependencies: ranges(wanted) };
      if (Object.keys(optional).length) {
        root.optionalDependencies = ranges(optional);
      }

      const installed = Object.entries({ ...wanted, ...optional }).map(([name, version]) => {
        const { tarball, integrity } = dist(name, version);
        const entry = { version, resolved: tarball, integrity, bin: { [name]: 'cli.js' }, os: packages[name][version].os };
        return [`node_modules/${name}`, name in optional ? { ...entry, optional: true } : entry];
      });

      return {
        'package.json': root,
        'package-lock.json': {
          name: root.name,
          version: root.version,
          lockfileVersion: 3,
          requires: true,
          packages: { '': root, ...Object.fromEntries(installed) },
        },
      };
    },

    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { startRegistry };
