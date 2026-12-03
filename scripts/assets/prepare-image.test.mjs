// EOB-336: prepare-image strips EXIF/XMP/GPS/ICC. The fixture is an 8x8 JPEG (about 1.3 KB) that
// carries EXIF (IFD0 + GPS IFD), XMP with a GPS field and an sRGB ICC profile.
// Run: node --test scripts/assets/
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { loadSharp, prepare } from './prepare-image.mjs';

const FIXTURE = resolve(import.meta.dirname, 'fixtures/exif-gps.jpg');
const GPS_IFD_POINTER_LE = Buffer.from([0x25, 0x88]); // tag 0x8825, Intel byte order
const sharp = loadSharp();
const outDir = mkdtempSync(join(tmpdir(), 'eob-336-'));
after(() => rmSync(outDir, { recursive: true, force: true }));

test('fixture really carries EXIF with GPS, XMP and ICC', async () => {
  const meta = await sharp(readFileSync(FIXTURE)).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.ok(
    meta.exif?.includes(GPS_IFD_POINTER_LE),
    'fixture EXIF has a GPS IFD',
  );
  assert.ok(
    meta.xmp?.toString('utf8').includes('GPSLatitude'),
    'fixture XMP has GPS',
  );
  assert.ok(meta.icc, 'fixture has an ICC profile');
});

test('output webp has no EXIF, XMP, IPTC, ICC or GPS markers', async () => {
  const r = await prepare(sharp, FIXTURE, outDir, 'test', 'exif-gps');
  const out = readFileSync(r.file);
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, 'webp');
  for (const field of ['exif', 'xmp', 'iptc', 'icc', 'tifftagPhotoshop']) {
    assert.equal(meta[field], undefined, `output must not carry ${field}`);
  }
  const raw = out.toString('latin1');
  for (const marker of [
    'EXIF',
    'Exif',
    'XMP ',
    'ICCP',
    'GPS',
    'FixtureCam',
    'ns.adobe.com',
  ]) {
    assert.ok(!raw.includes(marker), `output must not contain ${marker}`);
  }
  assert.match(
    r.key,
    /^portfolio-eobryandev-2\.0\/test\/exif-gps\.[0-9a-f]{8}\.webp$/,
  );
});

test('the script never opts back into metadata', () => {
  const src = readFileSync(
    resolve(import.meta.dirname, 'prepare-image.mjs'),
    'utf8',
  );
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(
    code,
    /\.(withMetadata|keepMetadata|keepExif|withExif|withExifMerge|keepXmp|withXmp|keepIccProfile|withIccProfile)\s*\(/,
  );
});
