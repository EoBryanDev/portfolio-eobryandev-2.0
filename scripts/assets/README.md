# Public image assets (owner procedure)

Public assets live in the OCI bucket `eobryandev` (region `us-phoenix-1`, namespace `axidysriu3ae`), one prefix per project. This project writes only below `portfolio-eobryandev-2.0/` (D-221-6, ADR 0003/0009). Nothing here runs in CI and no credentials are stored in git: you upload with your own OCI identity.

## Rule: public by design

The bucket is `ObjectReadWithoutList`: **every object in it is world-readable** (listing is denied, but a URL works for anyone). Upload only curated public images that the seed references. Never upload private files, documents, CVs with phone or address, backups, exports or Terraform state.

To remove an object, delete **all its versions**: versioning keeps previous versions for 30 days, so deleting only the current one leaves it readable through the version. If you uploaded something by mistake, delete every version first, then tell Security.

## 1. Prepare the image

Source portrait: `apps/web/public/hero-me.png` (PNG 2268x2268, 3.8 MB).

```
node scripts/assets/prepare-image.mjs apps/web/public/hero-me.png profile main --out-dir out
```

It re-encodes to WebP (longest side 1600 px, quality lowered until <= 500 KB), strips all metadata (EXIF/XMP/GPS, SR-BKT-5), asserts the output has none, refuses inputs that are not png/jpeg/webp, and prints the size, the object key and the upload command. It never uploads. It uses the `sharp` that comes with `next` (no extra dependency): run `pnpm install` first.

## 2. Upload (owner)

```
oci os object put --bucket-name eobryandev --namespace-name axidysriu3ae --region us-phoenix-1 --name <key> --file <file> --content-type image/webp --no-overwrite
```

`<key>` is `portfolio-eobryandev-2.0/<kind>/<slug>.<hash8>.webp`, as printed by the script. `--no-overwrite` fails if the key exists; a changed image gets a new key (hash8). The content type is always explicit (`image/webp`; never svg or html, SR-BKT-4).

## 3. Public URL

```
https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/<kind>/<slug>.<hash8>.webp
```

This is `ASSETS_BASE_URL` (`https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/`) plus `<kind>/<slug>.<hash8>.webp`. The seed stores that URL; the web `remotePatterns` allows exactly this prefix.
