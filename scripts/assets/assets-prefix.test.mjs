// Cross-check of the bucket prefix named in several places (D-221-6, lesson from EOB-214).
// Run: node --test scripts/assets/assets-prefix.test.mjs
// TODO(EOB-254, EOB-249, EOB-256): add the seed ASSETS_BASE_URL constant/regex, the Terraform output
// `public_assets_base_url` + prefix, and the web `remotePatterns` once those files exist.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { PREFIX, uploadCommand } from './prepare-image.mjs';

const root = resolve(import.meta.dirname, '../..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const BASE = 'https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/';

test('script prefix is the project prefix', () => {
  assert.equal(PREFIX, 'portfolio-eobryandev-2.0/');
  assert.equal(BASE, `https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/${PREFIX}`);
});

test('README, schema.md and threat-model name the exact base URL', () => {
  for (const f of ['scripts/assets/README.md', 'docs/data/schema.md', 'docs/security/threat-model.md']) {
    assert.ok(read(f).includes(BASE), `${f} must contain ${BASE}`);
  }
});

test('threat-model remotePatterns pathname uses the project prefix', () => {
  assert.ok(read('docs/security/threat-model.md').includes(`/n/axidysriu3ae/b/eobryandev/o/${PREFIX}**`));
});

test('README upload command equals the script command shape', () => {
  const readme = read('scripts/assets/README.md');
  const cmd = uploadCommand('<key>', '<file>');
  assert.ok(readme.includes(cmd), `README must contain: ${cmd}`);
  assert.ok(readme.includes(`${PREFIX}<kind>/<slug>.<hash8>.webp`));
});

test('no stale bucket name or prefix in the three places', () => {
  for (const f of ['scripts/assets/README.md', 'docs/data/schema.md', 'docs/security/threat-model.md']) {
    const t = read(f);
    assert.ok(!t.includes('portfolio-assets'), `${f}: stale bucket name`);
    assert.ok(!/\/o\/portfolio\//.test(t) && !/`portfolio\/<kind>/.test(t), `${f}: stale prefix`);
  }
});
