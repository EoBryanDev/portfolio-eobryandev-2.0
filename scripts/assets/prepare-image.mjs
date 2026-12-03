#!/usr/bin/env node
// Re-encode a curated public image to WebP (<= 500 KB, all metadata stripped) for the public bucket.
// Usage: node scripts/assets/prepare-image.mjs <input.png|jpg|webp> <kind> <slug> [--out-dir <dir>]
// Never uploads anything: it prints the object key and the OCI CLI command for the owner to run.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = 'portfolio-eobryandev-2.0/';
export const MAX_BYTES = 500 * 1024;
export const MAX_SIDE = 1600;
const ALLOWED = new Set(['png', 'jpeg', 'webp']);
const SLUG = /^[a-z0-9-]+$/;

// sharp is not a direct dependency: it comes with next (see pnpm-workspace.yaml, minimumReleaseAgeExclude).
// Resolve it the way next does, so no new dependency is added. SHARP_RESOLVE_FROM overrides the anchor file.
export function loadSharp() {
  const here = dirname(fileURLToPath(import.meta.url));
  const anchor =
    process.env.SHARP_RESOLVE_FROM ??
    resolve(here, '../../apps/web/package.json');
  const fromWeb = createRequire(anchor);
  try {
    return createRequire(fromWeb.resolve('next/package.json'))('sharp');
  } catch {
    try {
      return fromWeb('sharp');
    } catch {
      throw new Error(
        'sharp not found: run `pnpm install` at the repo root (or set SHARP_RESOLVE_FROM)',
      );
    }
  }
}

export async function prepare(sharp, input, outDir, kind, slug) {
  if (!SLUG.test(kind) || !SLUG.test(slug))
    throw new Error('kind and slug must match ^[a-z0-9-]+$');
  const src = readFileSync(input);
  const meta = await sharp(src).metadata();
  if (!ALLOWED.has(meta.format))
    throw new Error(
      `input format "${meta.format}" refused (png, jpeg or webp only)`,
    );
  // No withMetadata(): sharp drops EXIF/XMP/ICC/GPS by default; the assertion below proves it.
  let out;
  let quality = 85;
  for (; quality >= 40; quality -= 5) {
    out = await sharp(src, { limitInputPixels: 100_000_000 })
      .rotate() // applies EXIF orientation to the pixels before the tag is dropped
      .resize({
        width: MAX_SIDE,
        height: MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    if (out.data.length <= MAX_BYTES) break;
  }
  if (out.data.length > MAX_BYTES)
    throw new Error(
      `cannot get below ${MAX_BYTES} bytes (last ${out.data.length})`,
    );
  const check = await sharp(out.data).metadata();
  if (check.format !== 'webp') throw new Error('output is not webp');
  if (
    check.exif ||
    check.xmp ||
    check.iptc ||
    check.icc ||
    check.tifftagPhotoshop
  ) {
    throw new Error('output still carries metadata (EXIF/XMP/IPTC/ICC)');
  }
  const raw = out.data.toString('latin1');
  if (/Exif|http:\/\/ns\.adobe\.com|GPS/.test(raw))
    throw new Error('output contains EXIF/XMP/GPS markers');
  const hash8 = createHash('sha256').update(out.data).digest('hex').slice(0, 8);
  const name = `${slug}.${hash8}.webp`;
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, name);
  writeFileSync(file, out.data);
  const key = `${PREFIX}${kind}/${name}`;
  return {
    key,
    file,
    width: out.info.width,
    height: out.info.height,
    bytes: out.data.length,
    quality,
    hash8,
  };
}

export function uploadCommand(key, file) {
  return `oci os object put --bucket-name eobryandev --namespace-name axidysriu3ae --region us-phoenix-1 --name ${key} --file ${file} --content-type image/webp --no-overwrite`;
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--out-dir');
  const outDir = resolve(i >= 0 ? args.splice(i, 2)[1] : 'out');
  const [input, kind, slug] = args;
  if (!input || !kind || !slug) {
    console.error(
      `usage: ${basename(process.argv[1])} <input> <kind> <slug> [--out-dir <dir>]`,
    );
    process.exit(2);
  }
  const r = await prepare(loadSharp(), resolve(input), outDir, kind, slug);
  console.log(
    `size: ${r.width}x${r.height}, ${r.bytes} bytes, quality ${r.quality}, sha256[0:8] ${r.hash8}`,
  );
  console.log(`file: ${r.file}`);
  console.log(`key:  ${r.key}`);
  console.log('upload (owner, personal OCI identity, not run by this script):');
  console.log(uploadCommand(r.key, r.file));
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((e) => {
    console.error(`error: ${e.message}`);
    process.exit(1);
  });
}
