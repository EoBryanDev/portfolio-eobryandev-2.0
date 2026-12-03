# Data retention requirements - Dynamic portfolio via API

Epic P-EOB-5. Owner: DBA (requirements). Platform Engineering implements where/how (section 5). Schema: docs/data/schema.md. Backup facts below were read (read-only) from the infra repo `k8s/apps/infra/postgres/manifests` (`cluster.yaml`, `objectstore.yaml`, `scheduledbackup.yaml`).

## 1. What is retained

| Data | Where | Nature |
|---|---|---|
| Content tables (`profiles`, `career-entries`, `tech-categories`, `tech-skills`, `projects`) | database `eobryandev-portifolio` on `pg-main` | Public professional information the owner chose to publish: name is **not** stored (static in the web), city/state, job role, education institutions and years, employers and periods, skills, project descriptions and public links |
| Image objects | OCI bucket `eobryandev`, prefix `portfolio-eobryandev-2.0/` (public read, ADR 0003) | Curated public images (portrait, project screenshots) |
| Migration bookkeeping table | same database | Schema version only |
| Seed data files | git (`apps/api/src/database/seed/data`) | Same content as the tables; the primary source |

Not stored, by design: visitor data of any kind (no IPs, user agents, cookies, analytics, forms: scope non-goals), credentials, contact data (e-mail, phone, address), government or financial identifiers, any data about third parties. No data subject other than the owner exists in the database (A1). The API does not log visitor IPs/user agents (NFR section 5). Any future need to store personal data beyond public professional information is a DECISION and requires a new retention review.

## 2. How long

| Data | Retention | Deletion / anonymization |
|---|---|---|
| Content rows | While published. No history table, no soft delete; the current state is the seed in git | Removing an item from the seed deletes the row at the next seed run (hard delete). Git history keeps previous content (public information, owner's own repo) |
| `created_at`/`updated_at` | Same as the row | Dropped with the row |
| Backups of the database (CNPG Barman, OCI bucket `pg-backups`) | Recovery window **7 days** (`retentionPolicy: "1w"`, pruned once a day); full base backup every 4 days at 04:00 UTC plus continuous WAL archiving | A row deleted from the live DB disappears from backups at most ~7 days later (+1 day for the prune loop). No per-row backup deletion exists or is needed |
| Image objects in the bucket | Referenced objects: while referenced. Superseded objects (key changed because bytes changed, NFR-F3): keep **30 days** (covers a rollback to the previous image tag/seed, ADR/overview section 9), then delete | Owner deletes unreferenced objects manually after 30 days. Bucket versioning is `Enabled` (ADR 0003): noncurrent versions of deleted/overwritten objects must also be purged after 30 days (needs a lifecycle rule, section 5) |
| Application logs/traces | Not governed here (observability-standards); must not contain content secrets or visitor identifiers | n/a |

Compliance note: the data is the owner's own public professional profile, published by the owner's choice; under LGPD there is no third-party personal data and no visitor data processing in this epic, so no legal retention period, consent flow or DPO action applies. If the owner later wants stricter erasure of published personal data (e.g. removing the city), deleting from the seed removes it from the live site in <= 5 min (NFR-F1) and from backups in <= ~8 days; this is acceptable for public professional information. A stricter requirement would be a DECISION (not expected).

## 3. Backup and restore expectations (existing CNPG setup, unchanged by this epic)

- The `eobryandev-portifolio` database lives in the same `pg-main` cluster as other apps, so it is covered by the cluster backups: Barman Cloud plugin, S3-compatible OCI bucket, WAL archiving continuous (`isWALArchiver: true`), gzip, base backup every 4 days, recovery window 7 days. This epic adds **no** new backup mechanism.
- Content RPO / RTO: the database is a **projection of the seed in git**, so the primary recovery path is re-running the migrator Job (RTO <= 15 min, RPO = last merged seed; NFR-A6, ADR 0002). Backups are the secondary path and matter only for non-seed state, which does not exist in this epic.
- Cluster restore (disaster, PITR to any point inside the 7-day window) is whole-cluster: recover into a new CNPG cluster. There is no per-database restore; for this database the practical recovery is still the seed. A restored database must be followed by the migrator Job to reconcile schema and seed.
- Single instance (`instances: 1`, 10Gi local-path): accepted single point of failure (ADR 0002); the web fallback (FR-12) covers downtime.
- Restore test requirement for QA/Platform (once, before production acceptance): run the migrator against an empty database (full rebuild from seed) and confirm the API endpoints match the contract and the pre-wipe ETags. A cluster-level restore drill is Platform's existing responsibility and not widened by this epic.
- Migrations are expand/contract (schema.md section 9), so restoring a backup taken before a migration is compatible with the then-current API image.

## 4. Data lifecycle events

| Event | Behavior |
|---|---|
| Content edited | Edit seed in git -> merge -> migrator Job -> visible in <= 5 min |
| Item removed | Removed from seed -> hard deleted next run |
| Image replaced | New object key; seed URL updated; old object kept 30 days then deleted |
| Epic decommissioned | Drop database/role/bucket via infra repo (infra gate); backups age out within 7 days |

## 5. What Platform Engineering must implement (infra repo, infra gate)

1. **Read-only runtime role** `eobryandev_portifolio_ro` (schema.md section 8): create role, `CONNECTION LIMIT 10`, `GRANT CONNECT`, per-role/database `statement_timeout='5s'` and `idle_in_transaction_session_timeout='10s'`, in the same manner as `provision-portfolio`; create the Secret for the API (`DATABASE_URL` with the ro credential) next to the existing `portfolio-api` Secret pattern; the migrator keeps the owner credential. (Pending user confirmation, DECISION D2; without it the API uses the owner role.)
2. **Bucket lifecycle rule** for `eobryandev` (ADR 0003, Terraform): delete previous (noncurrent) object versions after 30 days. No expiry on current objects. Must stay within OCI Always Free (section 6).
3. **No change** to CNPG backup schedule, retention (`1w`) or ObjectStore: the existing configuration meets these requirements. Keep the existing backup alerts/monitoring (`podmonitor.yaml`); not widened.
4. Confirm the migrator Job runs as PreSync before the API rollout and that its failure alerts (`PortfolioMigrateFailed`, nfr.md) exist, since recovery relies on that Job.

The DBA implements nothing outside the application repo.

## 6. Fit within OCI Always Free Object Storage (hard constraint)

Always Free Object Storage is 20 GB of total storage (Standard + Infrequent Access + Archive combined, across all buckets in the tenancy) and 50,000 API requests per month; it is shared with the `pg-backups` bucket (ADR 0003; the infra manifests document a past overrun of the request quota by the backup prune loop, now reduced to roughly 257 requests/day, about 7,700/month). Figures below are the DBA's budget; Platform must verify the live usage of `pg-backups` and the current Always Free limits in the tenancy before the infra gate.

| Item | Budget / bound | Fits? |
|---|---|---|
| Current images | at most ~10 objects, each <= 500 KB originals (NFR-P7), about 5 MB | yes |
| Noncurrent versions kept 30 days | bound by changes: even 20 replaced images at 500 KB = 10 MB | yes |
| Hard cap for the portfolio prefix in `eobryandev` | **100 MB total including noncurrent versions** (about 0.5 % of 20 GB); exceeding it is a retention bug | yes |
| `pg-backups` | unchanged by this epic; Platform reports its current size so that `pg-backups` + 100 MB stays under 20 GB, with at least 10 % headroom | to verify (outside this epic) |
| Requests | image delivery path matters: with ADR 0009 option B the web optimizer fetches each image from the bucket once per cache lifetime and Cloudflare caches the result (tens to low hundreds of requests per month). With ADR 0009 option A (direct bucket URL in the browser) every visitor image view is a bucket request and could consume the 50,000/month shared with backups. Retention requirement: image delivery must not be option A. Lifecycle evaluation runs inside the service; Platform to confirm it is not metered against the request quota, and if it is, the rule costs about one operation per object per day at most (< 300/month) | yes with ADR 0009 B |

Adjustment made: the rule deletes only noncurrent versions after 30 days and sets the 100 MB cap; no Standard-to-Archive tiering, replication, or additional buckets (they could leave the free tier). If Platform cannot confirm the lifecycle rule is free, the fallback is no rule and the owner purges noncurrent versions manually (the cap still holds); in that case disable bucket versioning only through an infra DECISION, since ADR 0003 specifies it as Enabled.
