# 0003 - Public OCI Object Storage bucket for images, URL stored in the database

- Status: accepted (user constraint); delivery path in ADR 0009 (accepted)
- Date: 2026-11-28

## Context
Images (hero portrait `public/hero-me.png`, 3.8 MB PNG; project images, none today) must be served from the owner's object storage and referenced by URL from the database (G3, FR-7, FR-11). The infra repo already manages one private bucket (`pg_backups`) in `terraform/modules/oci/backups.tf`. Hard constraint: everything must stay within the OCI Always Free plan.

## Decision
- New bucket `portfolio-assets` created by Terraform in the infra repo (module `oci`, file `portfolio-assets.tf`):
  - `access_type = "ObjectReadWithoutList"`: public object GET, listing denied (R6, SR-BKT-1). Never `ObjectRead`.
  - `storage_tier = "Standard"` and `auto_tiering = "Disabled"`: Infrequent Access has retrieval fees, so automatic tiering must stay off.
  - `versioning = "Enabled"` plus an object lifecycle rule that deletes **previous object versions after 30 days** (see the Always Free section). The rule needs the IAM policy `Allow service objectstorage-<region> to manage object-family in compartment id <c>` (free).
  - No pre-authenticated requests (PARs), no CORS configuration (SR-BKT-3), no IAM user or keys for the apps.
  - Output: public base URL `https://objectstorage.<region>.oraclecloud.com/n/<namespace>/b/portfolio-assets/o/`.
- **Who can write:** only the owner's personal OCI identity (SR-BKT-2; accepted exception for the Terraform pipeline identity: RISK-EOB-255 in `docs/security/exceptions.md`). Before the bucket holds production content, the backup service policy is scoped to the `pg-backups` bucket only (SEC-002). Without that, its S3 keys could overwrite public images.
- **Uploads** (owner, OCI CLI, one-off step A5): keys `portfolio/<kind>/<slug>.<ext>`. A changed image gets a new key (cache busting). Explicit `--content-type` from the allowlist `image/webp`, `image/avif`, `image/png`, `image/jpeg`; never SVG or HTML (SR-BKT-4). EXIF/XMP/GPS stripped before upload (SR-BKT-5). Each file at most 500 KB, pre-compressed WebP/AVIF. Only assets referenced by the seed go in (SR-BKT-6 checklist).
- The DB stores the absolute URL plus `alt`, `width`, `height` inline (DBA D1). Seed validation rejects URLs outside `ASSETS_BASE_URL + portfolio/` (SR-API-9).
- `terraform apply` requires the user's infra gate; Cybersec reviews the plan (bucket access type, no PARs).

## Always Free compliance
| Limit (Always Free, from `terraform/modules/finops` and the free-tier exporter) | Impact of this bucket | Verdict |
|---|---|---|
| Object Storage 20 GB total, shared with `pg-backups` (Barman base backups + WAL, retention 1 week) | Current images about 4 MB; target under 10 MB including versions. Versioning keeps a copy on every overwrite or delete. The 30-day previous-version lifecycle rule caps that, and immutable keys make overwrites rare. | Fits. The existing `AlwaysFreeProjectedOverage` alert covers the shared quota. |
| Object Storage 50,000 API requests per month, shared with backups (WAL archiving is the main consumer; the free-tier exporter tracks it) | Uploads: tens per year. Reads: with ADR 0009 the browser never calls the bucket. The web optimizer fetches each (image, width, format) variant once per pod cache lifetime, at most about 100 GETs per web pod restart. Cloudflare caches the optimized output. The owner's periodic listing (SR-BKT-6) costs a few requests; do it at most monthly. | Fits. Direct bucket URLs in the browser (ADR 0009 option A) would cost one request per visitor per image and are rejected partly for this reason. |
| Outbound data transfer 10 TB per month | Bucket egress is only optimizer fetches (MBs) | Fits |
| Storage tiers | Standard only, auto-tiering disabled (IA retrieval is billed) | Fits |
| Budget alert at R$1 (`oci_budget_budget.free_tier`) | Any billed usage is detected | Guard rail stays |

## Consequences
- Everything in the bucket is world-readable: only intended public assets go there (R6).
- Recovery from defacement: restore the previous object version within the 30-day window (SR-BKT-7).
- If a CDN hostname is ever introduced, only the seed URLs change.

## Amendment 2026-11-29 (owner decision, story EOB-221, D-221-6)
- The bucket is **`eobryandev`** (not `portfolio-assets`): one public-assets bucket for all the owner's personal projects, region `us-phoenix-1`, namespace `axidysriu3ae`. Each project writes only below its own prefix; this project uses **`portfolio-eobryandev-2.0/`** (the repository name). New projects add a prefix, never a new bucket. Terraform file `terraform/modules/oci/public-assets.tf`, output `public_assets_base_url`.
- Keys: `portfolio-eobryandev-2.0/<kind>/<slug>.<hash8>.<ext>`. `ASSETS_BASE_URL` = `https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/`; the seed accepts only URLs with this exact prefix (replaces "`ASSETS_BASE_URL + portfolio/`").
- `ObjectReadWithoutList` is bucket-wide, so every object in `eobryandev` is public: only public-by-design assets are stored there, never backups, state or private files (`pg-backups` and `terraform-state` stay private and separate). A prefix is not a security boundary; writers stay limited to the owner identity (SR-BKT-2) and SEC-002 is fixed first.
- Always Free unchanged: < 1 MB for this project in the shared 20 GB pool (`pg-backups` about 4.5 GB).
