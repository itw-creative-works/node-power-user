// Libraries
const assert = require('assert');

// Runs outdated against this project itself, on the real registry. It installs
// nothing, so it needs no Socket, and a CI runner has none.
describe('outdated command (live)', function () {
  this.timeout(30000);

  let result;
  let library;

  before(async function () {
    library = new (require('../dist/index.js'))();
    result = await library.process({ _: ['outdated'], noPrompt: true, force: true });
  });

  it('should return a result object', () => {
    assert.ok(result);
  });

  it('should return allPackages as a Map', () => {
    assert.ok(result.allPackages instanceof Map);
  });

  it('should return desynced as an array', () => {
    assert.ok(Array.isArray(result.desynced));
  });

  it('should contain valid package entries with required fields', () => {
    for (const [name, pkg] of result.allPackages) {
      assert.equal(typeof name, 'string', 'key should be a string');
      assert.equal(pkg.name, name, 'pkg.name should match the map key');
      assert.equal(typeof pkg.packageVersion, 'string', 'packageVersion should be a string');
      assert.ok(pkg.installedVersion, 'installedVersion should exist');
      assert.ok(['prod', 'dev', 'peer', 'optional'].includes(pkg.type), `type should be prod/dev/peer/optional, got: ${pkg.type}`);
      assert.equal(typeof pkg.hasDiscrepancy, 'boolean', 'hasDiscrepancy should be boolean');
      assert.equal(typeof pkg.hasMajorUpdate, 'boolean', 'hasMajorUpdate should be boolean');
    }
  });

  it('should only flag hasMajorUpdate when major version actually differs', () => {
    for (const [name, pkg] of result.allPackages) {
      if (!pkg.latestVersion || !pkg.packageVersion) {
        continue;
      }

      const currentMajor = pkg.packageVersion.split('.')[0];
      const latestMajor = pkg.latestVersion.split('.')[0];

      if (currentMajor === latestMajor) {
        assert.equal(pkg.hasMajorUpdate, false,
          `${name} ${pkg.packageVersion} → ${pkg.latestVersion} incorrectly flagged as major update`);
      }
    }
  });

  it('should have latestVersion set for packages flagged as major', () => {
    for (const [name, pkg] of result.allPackages) {
      if (pkg.hasMajorUpdate) {
        assert.ok(pkg.latestVersion, `${name} flagged as major but has no latestVersion`);
      }
    }
  });

  it('desynced entries should have required fields', () => {
    for (const d of result.desynced) {
      assert.equal(typeof d.loc, 'string', 'loc should be a string');
      assert.ok(d.lockfileVersion, 'lockfileVersion should exist');
    }
  });

  it('should include publishedDate and daysSincePublish for packages with latestVersion', () => {
    for (const [name, pkg] of result.allPackages) {
      if (pkg.latestVersion && pkg.publishedDate) {
        assert.ok(pkg.publishedDate instanceof Date, `${name} publishedDate should be a Date`);
        assert.equal(typeof pkg.daysSincePublish, 'number', `${name} daysSincePublish should be a number`);
        assert.ok(pkg.daysSincePublish >= 0, `${name} daysSincePublish should be >= 0`);
      }
    }
  });

  it('daysSincePublish should be consistent with publishedDate', () => {
    for (const [name, pkg] of result.allPackages) {
      if (pkg.publishedDate && pkg.daysSincePublish != null) {
        const expected = Math.floor((Date.now() - pkg.publishedDate.getTime()) / (1000 * 60 * 60 * 24));
        assert.ok(Math.abs(pkg.daysSincePublish - expected) <= 1,
          `${name} daysSincePublish (${pkg.daysSincePublish}) should be within 1 day of calculated (${expected})`);
      }
    }
  });
});
