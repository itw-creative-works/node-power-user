// Libraries
const assert = require('assert');
const { createWorld } = require('./fixtures/world');

describe('packages command', () => {
  it('should list the packages of every block of package.json', async () => {
    const world = createWorld({
      files: {
        'package.json': {
          name: 'project',
          version: '1.0.0',
          dependencies: { 'a-prod': '^1.0.0' },
          devDependencies: { 'a-dev': '^2.0.0' },
          peerDependencies: { 'a-peer': '^3.0.0' },
          optionalDependencies: { 'an-optional': '^4.0.0' },
        },
      },
    });
    try {
      const { status, stdout, combined } = await world.npu(['packages']);
      assert.strictEqual(status, 0, combined);
      for (const line of [/a-prod +│ \^1\.0\.0/, /a-dev +│ \^2\.0\.0/, /a-peer +│ \^3\.0\.0/, /an-optional +│ \^4\.0\.0/]) {
        assert.match(stdout, line);
      }
    } finally {
      world.remove();
    }
  });
});
