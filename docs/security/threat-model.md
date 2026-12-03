# Threat model - Dynamic portfolio via API

- Epic: P-EOB-5 "Dynamic portfolio via API"
- Owner: Cybersecurity. Method: STRIDE per component and trust boundary.
- Date: 2026-11-28. Status: draft for the architecture gate. This is not a production gate verdict (see section 11 for the gate criteria).
- Inputs: docs/architecture/overview.md, docs/architecture/nfr.md, docs/api/openapi.yaml, docs/adr/0001-0010, docs/scope/dynamic-portfolio-api.md, current app repo (next.config.ts, Dockerfile, .github/workflows/docker-deploy.yml, pnpm-lock.yaml) and the infra repo `eobryandev-infra` (k8s/apps, terraform/modules/oci, terraform/modules/cloudflare, ansible/roles/firewall, tls, pgbackup, k3s_master, .github/workflows). Secret-bearing files (.env, terraform.tfvars) were not opened.
- Update 2026-11-29 (EOB-325, ADR 0014): registry moved from GHCR to OCIR (private repositories; tags mutable, see SEC-017); AS-7, AS-8, TB8, T-C3 revised; new asset AS-11 (`ocir-pull`), boundaries TB10/TB11, threats T-C7..T-C12, requirements SR-REG-1..9, credential scope check in section 4.3. GHCR mentions in sections 4.1/4.2 and in `docs/qa/eob-204-*`, `docs/qa/eob-210-*` are historical evidence of the images that ran then and stay as written.

## 0. Summary

The design is low-risk by nature: all content is public, there is no authentication, no user input, no write path and (with the recommended ADR 0008 A) no public API. The real exposure is concentrated in four places:

1. **The Next.js image optimizer and the Next runtime** (public, unauthenticated, server-side fetches). The currently deployed `next@16.2.6` has 5 critical advisories, 2 of them unauthenticated RCE in the Image Optimization API, and it was live in production (finding SEC-001; CLOSED 2026-11-28 by the EOB-204 hotfix, production runs `next@16.4.6` / `sharp@0.35.6`, see 4.1).
2. **The public bucket's write path**: an existing service identity (Postgres backups) has tenancy-wide `manage objects`/`manage buckets`, so it can overwrite or re-policy the new public bucket (SEC-002).
3. **Origin bypass**: the OCI LB accepts 80/443 from `0.0.0.0/0`, so Cloudflare protections (WAF, rate limiting, HSTS) can be bypassed by hitting the origin directly (SEC-003).
4. **Flat cluster network and over-privileged DB role**: no NetworkPolicy exists anywhere; the runtime API would use the DDL-capable owner role (SEC-004, SEC-005).

## 1. Scope and assumptions

In scope: apps/web (Next.js 16, standalone), apps/api (NestJS), migrator Job, Postgres database `eobryandev-portifolio` on CNPG `pg-main`, public OCI bucket for images, CI (GitHub Actions, OCIR per ADR 0014; GHCR until the web move of EOB-214), GitOps bump to `EoBryanDev/oci-infra`, Argo CD sync, Traefik ingress, Cloudflare proxy.

Out of scope (observed, reported as infra recommendations only): other apps (palpitai, Grafana, Argo UI), the Terraform pipeline itself, node OS hardening.

Assumptions:
- A-S1. All stored content is intended to be public (A1, A4). Confidentiality of content is not a goal; integrity and availability are.
- A-S2. Content changes only through git (seed) and a redeploy (A6): git history plus PR review is the audit trail.
- A-S3. Recommended ADR options (0007 A, 0008 A, 0009 B) unless stated; section 9 assesses the alternatives.
- A-S4. K3s runs its embedded kube-router NetworkPolicy controller (no `--disable-network-policy` in `ansible/roles/k3s_master`), so NetworkPolicy objects are enforced.

## 2. Assets

| ID | Asset | Property at risk | Notes |
|---|---|---|---|
| AS-1 | Site availability and integrity (`eobryandev.synit.top`) | I, A | Professional reputation; defacement is the main business impact |
| AS-2 | Content in Postgres (hero, stack, career, projects, passages) | I, A | Public data; reproducible from seed (RPO 0) |
| AS-3 | Image objects in the public bucket | I | World-readable by design; overwrite = defacement or malicious file hosting under the owner's tenancy |
| AS-4 | DB credentials: owner role `eobryandev_portifolio_app`, proposed read-only role | C | Secrets `portfolio-db` (ns databases), `portfolio-api` (ns apps) |
| AS-5 | Shared Postgres cluster `pg-main` | A, C | Shared with palpitai (which holds user accounts); DoS or lateral access hurts another app |
| AS-6 | Web and API pods (code execution context) | I | Foothold for lateral movement in ns `apps` and toward `databases`, `monitoring`, OCI IMDS |
| AS-7 | CI secrets: `INFRA_PAT`; `OCIR_USERNAME`/`OCIR_PASSWORD` (OCI auth token of the reused synit push user `github-cicd-user`); `OCI_CLI_*` (API key of the same user, retention job only) | C, I | `INFRA_PAT` can write to the GitOps repo that Argo syncs cluster-wide. The OCIR token and API key can push and delete images in every repository of the tenancy, synit's included (section 4.3) |
| AS-8 | Container images in OCIR: `<registry>/<ns>/portfolio-web`, `portfolio-api`, `portfolio-api-migrator` (private, tags mutable, root compartment) | I, A | Supply chain. Availability matters too: a deleted deployed digest breaks the next pod start |
| AS-9 | OCI credentials with object write: owner's CLI keys, backup service user S3 keys (Secret `pg-backup-s3`), TF pipeline user | C | Any of them can modify the public bucket |
| AS-10 | Owner's personal data in images (portrait EXIF/GPS) and career data | C (privacy) | Public by intent, but metadata leaks are unintended |
| AS-11 | k8s Secret `ocir-pull` (`kubernetes.io/dockerconfigjson`, ns `apps`) and its source, infra-repo secrets `OCIR_PULL_USERNAME`/`OCIR_PULL_PASSWORD` | C, I | Per DEC-0014-A it holds the push-capable synit token. Readable by anyone who can read Secrets in `apps` or edit the infra repo workflows |

## 3. Trust boundaries and data flows

```
[Internet visitor] --TB1--> [Cloudflare edge] --TB2--> [OCI LB :443 (open to 0.0.0.0/0)] --> [Traefik, kube-system]
                                     ^                                   ^
                                     |                     (origin bypass: direct to LB IP, SEC-003)
                                     |
                         --TB3--> [portfolio-web pod, ns apps]
                                     |  /_next/image fetch  --TB5--> [OCI Object Storage public bucket]
                                     |  SSR content fetch   --TB4--> [portfolio-api pod, ns apps] --TB6--> [pg-main, ns databases]
                                     |                                                                       ^
                                     |                          [migrator Job, ns apps, owner role] ---------+
[Owner workstation] --TB7 (OCI CLI, owner keys)--> [bucket]
[GitHub Actions] --TB8 (OCIR push with OCIR_*, INFRA_PAT)--> [oci-infra repo main] --> [Argo CD root-app, cluster-wide] --> cluster
[GitHub Actions ocir-seed / ocir-retention] --TB11 (GHCR read -> OCIR write; OCI API delete)--> [OCIR]
[kubelet on k3s nodes] --TB10 (image pull, Secret ocir-pull)--> [OCIR <registry>/<ns>/*]
[Other workloads: palpitai, monitoring, argocd] --TB9 (flat pod network)--> api, pg-main
```

| ID | Boundary | Crossing data | Current control |
|---|---|---|---|
| TB1 | Internet to Cloudflare | HTTPS requests | Cloudflare proxy (TLS, DDoS); zone settings are dashboard-managed (not in code) |
| TB2 | Cloudflare to origin | HTTPS with origin cert `argo-origin-tls` | None restricting the source: security list allows 80/443 from anywhere |
| TB3 | Traefik to web pod | HTTP inside cluster | None (no NetworkPolicy) |
| TB4 | web to api | HTTP, cluster-internal, no auth | ClusterIP only (ADR 0008 A) |
| TB5 | web to bucket (server-side) | HTTPS GET of images | `remotePatterns` (planned) |
| TB6 | api / migrator to Postgres | Postgres protocol with password | Role password; no NetworkPolicy; TLS not specified |
| TB7 | Owner to bucket | Object PUT | Owner OCI IAM; OCI Audit |
| TB8 | CI to registry (OCIR) and GitOps repo | Images, manifest commits | `OCIR_*` only in the push jobs of `web-image.yml`/`api-image.yml` on `main`, `ci.yml` secret-reference check; `INFRA_PAT`; Argo `default` project |
| TB9 | Other workloads to portfolio and DB | Any TCP | None (flat network) |
| TB10 | Cluster to OCIR (pull) | Image layers; the `ocir-pull` credential | Private repos; Secret created by Ansible role `ocirpull` (`no_log`); referenced only by portfolio ServiceAccounts |
| TB11 | One-off seed and weekly retention to OCIR | GHCR -> OCIR copy by digest; OCI API image deletes | Seed asserts identical digest + Trivy; retention keeps deployed and previous digests, dry run first; `OCI_CLI_*` only in `ocir-retention.yml` |

## 4. Existing findings (evidence-based, pre-implementation)

| ID | Severity | Finding | Location | Required action | Feeds |
|---|---|---|---|---|---|
| SEC-001 | **Critical** (CLOSED 2026-11-28, see 4.1) | `next@16.2.6` (locked and deployed, tag `c45646e` = HEAD) matches 5 critical advisories, incl. unauthenticated RCE in the Image Optimization API (GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw), RCE in `use cache` (GHSA-673q-mjm6-r5xr) and 11 high (SSRF in image optimization GHSA-cjq9-62q9-8jv4, SSRF in rewrites, proxy bypass, DoS). `next/image` is used by Hero and ProjectShowcase, so `/_next/image` is reachable in production now. Also `sharp@0.34.5` (3 high, libvips/libheif/librsvg), `postcss` (2 high). | `package.json`, `pnpm-lock.yaml` | Upgrade `next` (and `eslint-config-next`) to the latest patched release, at least `>=16.4.1` at scan time; ensure `sharp>=0.35.5`, `postcss>=8.5.18`. Re-run audit. Do it before or independent of the epic (DECISION D1). | Hotfix, F1 |
| SEC-002 | **High** | Backup service group policy: `manage buckets in tenancy` and `manage objects in tenancy`. Its S3 keys (k8s Secret `pg-backup-s3` in ns databases, GitHub secrets) could overwrite/delete public images, upload HTML/SVG, or change the bucket's `access_type` to allow listing. | `terraform/modules/oci/backups.tf` (`oci_identity_policy.backup_svc`) | Scope to the backup bucket: `... to manage objects in compartment id <c> where target.bucket.name = '<pg_backups>'` and `... to read buckets in compartment id <c> where target.bucket.name = '<pg_backups>'` (verify Barman needs; test a backup and WAL archive after apply). Must land before the bucket holds production content. | F3 |
| SEC-003 | **High** (MITIGATED 2026-12-01, see 4.4; the LB public IP was not tested directly, R-3) | Origin accepts 80/443 from `0.0.0.0/0`. Anyone who learns the LB IP can bypass Cloudflare (WAF, rate limiting, HSTS, cache) by sending `Host: eobryandev.synit.top` directly; this nullifies edge rate limiting on `/_next/image` and `/`. Pre-existing; affects all hosted apps. | `terraform/modules/oci/network.tf` (`k3s_sec_list` ingress 80/443) | Restrict origin to Cloudflare (DECISION D2): either security-list ingress limited to Cloudflare IP ranges, or Cloudflare Authenticated Origin Pulls (mTLS) enforced in Traefik TLSOption. | F9 / infra |
| SEC-004 | Medium | No NetworkPolicy exists in any namespace. Any pod (palpitai, observability, a compromised web pod) can reach `pg-main-rw:5432`, the future API, and the OCI metadata endpoint. | `k8s/apps/**` (absence) | NetworkPolicies of section 6.4 for all portfolio pods (this epic). `pg-main` ingress policy recommended for infra. | F9 |
| SEC-005 | Medium | Runtime API planned with owner role (DDL, ownership of all tables). SQL injection or RCE in the API becomes schema destruction and content tampering. | ADR 0002, NFR-S7 | Read-only runtime role (section 6.2). NFR-S7 is confirmed as **required**, not optional. | F2, F9 |
| SEC-006 | Medium (verify) | New databases grant `CONNECT` and `TEMP` to `PUBLIC` by default, so other roles on pg-main (e.g. palpitai's role) can connect to `eobryandev-portifolio`. | `provision-portfolio.yaml` (no REVOKE) | `REVOKE ALL ON DATABASE "eobryandev-portifolio" FROM PUBLIC;` then explicit `GRANT CONNECT` to owner and read-only role. | F2 / infra |
| SEC-007 | Medium (ACCEPTED 2026-11-29, `docs/security/exceptions.md`) | `INFRA_PAT` pushes straight to `oci-infra` `main`; Argo `root-app` (project `default`, cluster-wide destination) syncs all of `k8s/apps`, incl. `infra/`. A compromised app workflow or PAT equals cluster-admin. | `.github/workflows/docker-deploy.yml`, `ansible/roles/argocd/templates/root-app.yaml.j2` | Fine-grained PAT (single repo, `contents: write` only, expiry <= 90 days) used only in the bump job, behind a GitHub `environment`; bump step asserts `git diff --name-only` equals exactly `k8s/apps/apps/portfolio/kustomization.yaml` before push; dedicated Argo `Application` + `AppProject` for portfolio (section 6.8). | F1, F9 |
| SEC-008 | Medium | `portfolio-web` Deployment has no `securityContext`, default service account token is automounted, no ephemeral storage limits. | `k8s/apps/apps/portfolio/app.yaml` | Pod hardening of section 6.9 for web, api, migrator. | F9 |
| SEC-009 | Low (CLOSED 2026-11-29, see 4.2) | Actions pinned by mutable tags (`@v4`, `@v3`, `@v6`); image also pushed as `:latest`; `lucide-react: "latest"` in package.json (unpinned range). | workflow, `package.json` | Pin actions by commit SHA (Dependabot keeps them updated); stop pushing `:latest`; pin `lucide-react` to a caret range of a known version. | F1 |
| SEC-010 | Low (CLOSED 2026-11-29, see 4.2) | No `.dockerignore`; builder stage runs `COPY . .` (local builds could copy `.env*` into a layer). | repo root | `.dockerignore` per app with `.env*`, `.git`, `node_modules`, `coverage`, `*.pem`, `docs/`. | F1 |
| SEC-011 | Low | K3s installed with `--write-kubeconfig-mode 644` (cluster-admin kubeconfig world-readable on the master node); instances may expose legacy IMDSv1. | `ansible/roles/k3s_master/tasks/main.yml`, `terraform/modules/oci/compute.tf` | Infra hardening: kubeconfig 600; `instance_options { are_legacy_imds_endpoints_disabled = true }`. Not blocking this epic. | infra backlog |
| SEC-012 | Info | Bootstrap role `app` (Secret `pg-main-app`) is a member of the portfolio owner role, so its holder is effectively portfolio owner. Accepted as DBA/admin path. | `provision-portfolio.yaml` | None; document. | - |
| SEC-013 | Info (VERIFIED 2026-12-01 with the rollout HSTS max-age 86400, raise per I-1; see 4.4) | Cloudflare zone settings (SSL mode, HSTS, min TLS, Always Use HTTPS) are dashboard-managed and could not be verified from code. | `terraform/modules/cloudflare/zone.tf` | Verify SSL mode "Full (strict)", HSTS enabled (max-age >= 6 months, includeSubDomains only after checking all subdomains are HTTPS), min TLS 1.2. Evidence screenshot or API output at the production gate. | F9 |
| SEC-014 | **High** (MITIGATED 2026-11-29, see 4.2; residual EXC-001, expires 2026-12-29) | Runtime base image `node:20-bookworm-slim` (debian 12.13) of `ghcr.io/eobryandev/portfolio-web:34abed4`: Trivy 2026-11-28 reports OS packages 58 (52 high, 6 critical; 6 with a Debian fix available, the rest affected/deferred/will_not_fix, e.g. zlib1g, libgnutls30, perl-base) and the npm CLI bundled in the base image (`/usr/local/lib/node_modules/npm`) 22 (21 high, 1 critical: `tar` CVE-2026-59873; also brace-expansion, minimatch, glob, cross-spawn). App dependencies under `/app/node_modules` (next, sharp, @img/*, react): 0. The npm CLI, corepack and yarn are not used at runtime (entrypoint is `node server.js`), so reachability is low, but they are shell-reachable after an RCE. Node 20 reaches upstream EOL 2026-04-30. | `Dockerfile` (`FROM node:20-bookworm-slim` for base and runner) | Move runner to a supported Node LTS (22 or 24) slim or distroless base; remove npm/corepack/yarn from the runner stage; `apt-get upgrade` or rebuild on the latest base digest; enforce with SR-CI-3. Until then: user-accepted SR-CI-8 exception or fix ticket. | F1 (or hotfix) |

Baseline scan evidence (2026-11-28, `pnpm audit` against the current lockfile): production deps 39 advisories (5 critical, 16 high, 16 moderate, 2 low); all deps 98 (5 critical, 42 high). Pattern-based secret scan of the worktree and full git history (42 commits): no matches. Dedicated scanners (gitleaks, Trivy, Semgrep) are not installed locally; they are CI requirements (section 6.10).

### 4.1 SEC-001 closure (2026-11-28)

Status: **CLOSED** 2026-11-28 by Cybersecurity (EOB-261 / EOB-204 hotfix). Merge SHA `34abed4` on `main`; GitOps bump `oci-infra` `ea6393b` (`newTag: c45646e` -> `34abed4`).

Evidence:

- Production smoke: `docs/qa/eob-204-production-smoke.md` (checks 1-7 PASS; CI run 46199391680 audit job gated build-push; pod imageID equals the pushed digest `sha256:1957197e...29233d7`).
- Versions in the deployed image (static inspection of the exported arm64 filesystem): `next 16.4.6`, `sharp 0.35.6`, `@img/sharp-linux-arm64 0.35.6`, `@img/sharp-libvips-linux-arm64 1.3.5`, user `nextjs` uid 1001. Lockfile: `next@16.4.6`, `sharp@0.35.6`, `postcss@8.5.23` and `8.5.34`.
- Runtime proof that sharp loads on arm64 in production: `/_next/image?url=/hero-me.png&w=640&q=75` returns 200 `image/webp` from the new pod (the optimizer transcodes PNG to WebP only through sharp). This substitutes for the not-run `kubectl exec` version print.
- Negative checks on production: N-1 external URL 400, N-2 IMDS SSRF 400, N-3 protocol-relative 400, N-6 nonexistent local 404. N-6 changed from 400 (old pod, next 16.2.6) to 404 (next 16.4.6): the optimizer now rejects an unresolvable local URL as "internal response is invalid" instead of "isn't a valid image". It is still a rejection without a fetch outside the app, without a body leak and without a 5xx; 404 is the value the test plan expects (`docs/qa/eob-204-test-plan.md` N-6, P-5) and matches `docs/qa/eob-204-validation.md`. No further action.
- Re-check by Cybersecurity, 2026-11-28 ~23:08 UTC: `pnpm audit --prod` "No known vulnerabilities found"; OSV querybatch (api.osv.dev) for npm `next@16.4.6`, `sharp@0.35.6`, `@img/sharp-linux-arm64@0.35.6`, `@img/sharp-libvips-linux-arm64@1.3.5`, `postcss@8.5.23`, `postcss@8.5.34`: no vulnerabilities.
- Trivy (`aquasec/trivy:latest` via `docker run --rm`, image `ghcr.io/eobryandev/portfolio-web:34abed4`, `--platform linux/arm64`, severity HIGH,CRITICAL, scanned without running the image): 0 findings in every `/app/node_modules` package. Base image findings are tracked separately as SEC-014.

Judgement on the limits of the verification: the ~2 min watch and the static-only arm64 version check are sufficient to close SEC-001, because SEC-001 is a vulnerable-version finding and closure needs the patched versions to be what is serving. Digest equality, static versions, a clean audit/OSV/Trivy for app libraries and a working optimizer on the new pod show that. A longer soak is an availability concern (QA/DevOps), not a security condition.

Residual items (not blocking the closure):

1. SEC-014 base image (Node 20 EOL, OS and bundled-npm high/critical): needs a user decision (fix ticket or SR-CI-8 exception). Trivy is not yet in CI (SR-CI-3); until then a weekly manual re-scan of the deployed tag.
2. SR-CI-7 / SEC-009: workflow actions still pinned by mutable tags; pin by SHA in F1.
3. M-1 re-check (carried over from the EOB-204 review; not defined in this repo's docs, the orchestrator should link its source): re-verify before the next production promotion.
4. Gate 11.1 exception: the hotfix went to production without the full section 11 item 1 evidence (no image scan, SAST or secret scan in CI). Recorded as an exception for this hotfix only; it does not carry over to epic features.
5. Runtime `kubectl exec` version print on arm64 not run; covered indirectly by the 200 `image/webp` optimizer response.

### 4.2 SEC-009, SEC-010, SEC-014 closure (2026-11-29, cutover step 1, EOB-210 / EOB-308)

Status: SEC-009 **CLOSED**, SEC-010 **CLOSED**, SEC-014 **MITIGATED** (residual accepted as EXC-001 until 2026-12-29), SEC-007 **ACCEPTED** (`docs/security/exceptions.md`). Closed by Cybersecurity on 2026-11-29. Commit under test `bf330dc` (PR #4), image `ghcr.io/eobryandev/portfolio-web:bf330dc@sha256:aca938565e1fb413dea5b16a7ff7116ad1790e9bed711f6f00297b4208d2b614`.

Evidence:

- QA production smoke: `docs/qa/eob-210-production-smoke-step1.md` (pipeline order, bump, cluster, 11/11 smoke, probe 326 requests 0 non-200).
- CI run `web-deploy.yml` 46269715259: jobs audit, image/build-scan, image/push and bump all succeeded, and audit finished before image started. The Trivy gate (`aquasec/trivy` pinned by digest, `--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`) reports `debian 13.8` 0 and every `app/node_modules` node-pkg target 0. Runner base `gcr.io/distroless/nodejs24-debian13@sha256:235cae47...9211`, so Node 20 EOL and the bundled npm/corepack/yarn are gone.
- Digest consistency: the push log digest, the bump commit `oci-infra` `5059d50c` (touches only `k8s/apps/apps/portfolio/kustomization.yaml`, `digest:` field) and the pod imageID are the same `sha256:aca93856...b614`.
- SEC-009: every `uses:` in `.github/workflows/*.yml` is pinned to a 40-character SHA. `lucide-react` is `^1.14.0`. The push step only pushes `$IMAGE:<short sha>`, with no `:latest` in the run log (0 matches) and the workflows say "No :latest tag is ever produced". The GHCR versions API was not reachable because the token lacks `read:packages`, so the registry-side tag list was not checked.
- SEC-010: the root `.dockerignore` exists and excludes `.env*`. The build log loads `.dockerignore`.
- SEC-014 residual: libssl3t64 QUIC DoS (`fix_deferred`, not reachable), accepted by the owner as EXC-001, expiry 2026-12-29. The Trivy gate fails on any fixable HIGH or CRITICAL.

Residual items: re-review EXC-001 by 2026-12-29 (without a renewal the gate is FAIL). Optional: list GHCR tags with a `read:packages` token to confirm that no old `:latest` from before F1 is still in the registry.

### 4.3 Scope of the reused synit OCIR credential (EOB-325, 2026-11-29)

Method: read-only, no OCI login, no CLI call, no secret value printed or stored. Read: `synit-cloud-vps/terraform/oci/iam.tf`, `outputs.tf`, and from its local `terraform.tfstate` only resource types, names, policy statements and states (`jq`, OCIDs masked). Tenancy and compartment were compared between the synit and the eobryandev-infra `terraform.tfvars` by SHA-256 prefix of the OCID values only. `~/.oci/config` exists but was not used (that would authenticate).

VERIFIED (as declared in Terraform and present in state, all `ACTIVE`):
- Same tenancy as eobryandev-infra; synit's `compartment_id` is the tenancy root (same hash as `tenancy_ocid`).
- Synit has **two** OCIR users: `github-cicd-user` in `ci-cd-group` with `Allow group ci-cd-group to manage repos in compartment id <tenancy>`, and `k8s-pull-user` in `k8s-pull-group` with `Allow group k8s-pull-group to read repos in compartment id <tenancy>`. Each has one Terraform-managed auth token.
- Consequence: the push user can create, push, overwrite and delete (tags are mutable) images in **every** repository of the tenancy, synit's and portfolio's included. `manage repos` grants no Object Storage, IAM or compute rights, so `pg-backups` is not reachable through this policy. Retention by API key works with `manage repos` (image delete is covered).
- Region in both `terraform.tfvars` is `us-phoenix-1` (key `phx`), not `us-ashburn-1` as ADR 0014 assumes. `OCIR_REGISTRY` should be `phx.ocir.io` and `OCI_CLI_REGION` `us-phoenix-1` (SEC-016).
- The tokens are Terraform outputs, so their values are in synit's local state file. Rotation goes through synit Terraform and changes the value for every consumer.

NOT VERIFIED: memberships or policies created outside Terraform (for example the user added to `Administrators` in the console), and any API key already on the user. Owner steps (console, read-only):
1. Identity & Security > Domains > Default > Users > `github-cicd-user` (and `k8s-pull-user`) > Groups: expected only `ci-cd-group` (resp. `k8s-pull-group`). Also check "API keys" and "Auth tokens" for unexpected entries.
2. Identity & Security > Policies (root compartment, and any child compartment): every policy whose statements name that group. Expected exactly one statement per group as above.
3. Confirm that no statement gives the group `manage all-resources`, `manage object-family`/`objects`/`buckets`, or any `use`/`manage` on IAM; only `manage repos` (push user) and `read repos` (pull user).

| ID | Severity | Finding | Location | Required action | Feeds |
|---|---|---|---|---|---|
| SEC-015 | Medium (owner-accepted 2026-11-29, DEC-0014-A) | ADR 0014 decision 5/6 puts the push-capable `github-cicd-user` token into the cluster as `ocir-pull`, although synit already has a read-only `k8s-pull-user` in the same tenancy. | ADR 0014 decision 5/6, EOB-326 | SR-REG-3: feed `OCIR_PULL_*` from `k8s-pull-user` (no new user, same reuse decision). Needs an owner confirmation because it changes the DEC-0014-A wording | EOB-326 |
| SEC-016 | Low (correctness, not exploitable) | Region mismatch: ADR 0014 and its owner steps say `iad`/`us-ashburn-1`; both tfvars say `us-phoenix-1`. A wrong registry host fails the login and the pull, a wrong CLI region makes retention find nothing | ADR 0014 Context, Owner prerequisites 1 and 4 | Architect corrects the ADR; owner confirms in the console | EOB-324, EOB-327 |
| SEC-017 | Low (owner-accepted 2026-11-29) | OCIR tags are mutable: the OCI API rejects `is_immutable` (`400 ... not currently supported`), so a push credential can overwrite a SHA tag | `registry.tf` (oci-infra PR #4), ADR 0014 decision 4 | Deploy by digest only (SR-GO-3), retention never deletes deployed/previous digests, seed identical-digest assertion, Trivy by digest; revisit when OCIR supports immutability. Note: Cybersec to review at EOB-320. | T-C3, SR-REG-1 |

### 4.4 SEC-003 mitigation and SEC-013 verification (2026-12-01, EOB-207 / EOB-259)

Status: SEC-003 **MITIGATED**, SEC-013 **VERIFIED** by Cybersecurity on 2026-12-01. Verdict: PASS with improvements. Evidence: `docs/security/eob-207-evidence.md`.

- Implementation (ADR 0011 option A), `oci-infra` `main`: #17 `b8a74d2` drift workflow, #18 `380c196` Cloudflare edge settings and `/_next/image` rate limit, #19 `6d809c9` security list 80/443 only from Cloudflare IPv4 (dynamic list, non-empty and < 200 rules preconditions). Applied from `main` via `terraform.yml` (3 added, 1 changed, 0 destroyed).
- Observed: direct 80/443 to the node IP times out; SSH 22, `kubectl` and node readiness intact; all four hosts served via Cloudflare with HSTS; SSL strict, min TLS 1.2, Always Use HTTPS; Origin CA certs valid to 2041; 60 parallel `/_next/image` requests gave 22 `429`.

Residual risk (Low, no user acceptance needed): new Cloudflare ranges require a re-apply (monthly drift workflow flags it); the IP allowlist trusts all of Cloudflare rather than this zone only (Authenticated Origin Pulls would close it); LB backend health, the `10.0.0.0/16` rule and direct access to the LB public IP were not directly tested. HSTS `max-age` is 86400 during rollout and must be raised to 15552000 (improvement card). Process lesson: the #19 apply from its own branch briefly destroyed #18 resources; apply only from `main` after merge.

## 5. STRIDE analysis

Likelihood (L) and impact (I): H/M/L. Mitigation IDs refer to section 6.

### 5.1 portfolio-web (public: `/`, `/_next/image`, `/_next/static`, `/healthz`, `/readyz`)

| ID | STRIDE | Threat | L/I | Mitigations | Residual |
|---|---|---|---|---|---|
| T-W1 | E | RCE through known Next.js / sharp / libvips vulnerabilities (image optimizer, `use cache`, RSC) | H/H (today) | SEC-001 upgrade; SR-CI-2/3 block on high/critical; SR-IMG-*; Renovate/Dependabot for Next; SR-K8S-* limits blast radius; SR-NET-3 egress | Low after upgrade; zero-days remain (accepted, mitigated by pod hardening) |
| T-W2 | I/E | SSRF via `/_next/image?url=` to internal services, OCI IMDS (169.254.169.254), or arbitrary hosts | M/H | SR-IMG-1 exact `remotePatterns`, SR-IMG-3 `maximumRedirects: 0`, SR-NET-3 egress except private ranges and IMDS | Low |
| T-W3 | D | CPU/memory/disk exhaustion through optimizer cache-key cardinality (`w`, `q` combinations) or origin bypass | M/M | SR-IMG-4 minimal `deviceSizes`/`imageSizes`/`qualities`; SR-IMG-5 bounded cache dir; SR-RL-1/2; SEC-003; limits (NFR-C3) | Low (SEC-003 mitigated 2026-12-01: origin only from Cloudflare IPv4, `/_next/image` limited to 30 req/10 s per IP; residual R-1/R-2 in 4.4) |
| T-W4 | D | SSR amplification: page views trigger API/DB calls | L/M | ADR 0007 A data cache (5 calls per 5 min), 1.5 s timeout, no retries | Low |
| T-W5 | T | Stored XSS from content (seed) rendered into HTML; `javascript:` URLs in project links | L/M | SR-API-9 seed validation (https-only URLs, plain text), React escaping, no `dangerouslySetInnerHTML` (SR-WEB-2), CSP (SR-HDR-1) | Low |
| T-W6 | T | Clickjacking / content injection via framing | L/L | `frame-ancestors 'none'`, `X-Frame-Options: DENY` | Low |
| T-W7 | I | Information disclosure: `X-Powered-By`, stack traces, `API_BASE_URL` leaked to the client bundle, source maps | M/L | SR-WEB-1 `poweredByHeader: false`, `productionBrowserSourceMaps: false`, server-only content client, no `NEXT_PUBLIC_` for internal URLs | Low |
| T-W8 | S | Cache poisoning at Cloudflare (unkeyed headers changing responses) | L/M | No HTML caching at Cloudflare in this epic (ADR 0007); `/_next/image` responses keyed by full URL; no `Vary` on untrusted headers | Low |
| T-W9 | E | SSRF / DoS through Server Actions or rewrites (advisories GHSA-89xv, GHSA-p9j2, GHSA-m99w) | L/M | SR-WEB-3: no Server Actions (`'use server'`) and no rewrites in this epic; upgrade | Low |

### 5.2 portfolio-api (cluster-internal)

| ID | STRIDE | Threat | L/I | Mitigations | Residual |
|---|---|---|---|---|---|
| T-A1 | S | Any pod in the cluster calls the API (no auth) | M/L | SR-NET-1 ingress only from web; content is public anyway | Low |
| T-A2 | T | Write attempts (POST/PUT/PATCH/DELETE), method override headers | L/M | SR-API-1 global 405 guard before routing, SR-API-2 no body parsing, no `X-HTTP-Method-Override`, read-only DB role (SR-DB-*) | Very low (two independent layers) |
| T-A3 | T/E | SQL injection | L/H | No user-controlled input reaches SQL (no params/queries in contract); ORM query builder only; SR-API-6 ban raw SQL; read-only role; `default_transaction_read_only` | Very low |
| T-A4 | I | Error responses leak SQL, stack, connection string | M/M | SR-API-5 problem+json filter with generic `detail`; SR-SEC-4 log redaction | Low |
| T-A5 | I | Over-exposure of DB columns added later | L/L | SR-API-7 explicit DTO mapping (no `SELECT *` passthrough), contract tests with `additionalProperties: false` | Low |
| T-A6 | D | Slowloris / large headers / slow queries exhausting the pod or DB pool | L/M | SR-API-3 server timeouts; SR-DB-3 `statement_timeout` 5 s on runtime role; pool max 5; connection timeout | Low |
| T-A7 | R | Log injection via `X-Request-Id` / `traceparent` | L/L | SR-API-4 validate/replace request id; JSON logger escapes | Low |
| T-A8 | I | `/readyz` reveals dependency details | L/L | Only `ok`/`error` values (contract already) | Low |

### 5.3 Postgres (pg-main, database `eobryandev-portifolio`)

| ID | STRIDE | Threat | L/I | Mitigations | Residual |
|---|---|---|---|---|---|
| T-D1 | E | Compromised API process alters schema/content | M/H | SR-DB-1 read-only role for runtime (SEC-005) | Low |
| T-D2 | S | Other workloads/roles connect to this database | M/M | SR-DB-4 REVOKE PUBLIC (SEC-006); SR-NET-5 pg-main ingress policy (infra) | Low after both |
| T-D3 | I | Credentials sniffed on the node-to-node VXLAN (unencrypted flannel) | L/M | SR-DB-5 `sslmode=require` (CNPG serves TLS by default) | Low |
| T-D4 | D | Portfolio exhausts shared connections or CPU, hurting palpitai | L/M | Connection limits (role 20, runtime role 10), pool 5/2, statement timeout, web caching | Low |
| T-D5 | T | Destructive or non-backward-compatible migration | L/M | DBA review, expand/contract (NFR-A5), reviewed `down.sql`, Barman backups, seed reproducibility | Low |

### 5.4 Migrator Job

| ID | STRIDE | Threat | L/I | Mitigations | Residual |
|---|---|---|---|---|---|
| T-M1 | T | Malicious or malformed seed data (bad URLs, HTML, non-bucket images) | L/M | SR-API-9 seed validation at run time and DB CHECK constraints; PR review | Low |
| T-M2 | E | Owner credentials exposed to the long-running API | M/M | SR-SEC-1 separate Secret only mounted by the Job | Low |
| T-M3 | D | Job hangs holding locks during PreSync, blocking deploys | L/L | `activeDeadlineSeconds`, `lock_timeout`, `backoffLimit` | Low |

### 5.5 Public bucket

| ID | STRIDE | Threat | L/I | Mitigations | Residual |
|---|---|---|---|---|---|
| T-B1 | I | Enumeration of objects; accidental upload of non-public files | M/M | SR-BKT-1 `ObjectReadWithoutList`; SR-BKT-6 upload checklist; separate bucket from backups | Low (object URLs are guessable from keys, which is fine for public assets) |
| T-B2 | T | Overwrite/defacement or hosting of phishing HTML/SVG via any identity with object write | M/H | SEC-002 scope backup IAM; SR-BKT-2 no app credentials, no write PARs; versioning; OCI Audit | Low after SEC-002 |
| T-B3 | T | Wrong `Content-Type` (e.g. `text/html`, `image/svg+xml`) making the bucket serve active content | L/M | SR-BKT-4 explicit raster content types only; SR-IMG-2 SVG disabled in optimizer | Low |
| T-B4 | I | EXIF/GPS metadata in the portrait leaks location | M/L | SR-BKT-5 strip metadata before upload | Low |
| T-B5 | D | Hotlinking draining request/egress quota (shared 20 GB Always Free with backups) | L/L | ADR 0009 B (browser hits Cloudflare cache, not the bucket); free-tier alerts exist | Low |
| T-B6 | E | Bucket re-policied to public-list or public-write by TF drift | L/M | TF plan reviewed by Cybersec at the infra gate (SR-BKT-1) | Low |

### 5.6 CI/CD and GitOps

| ID | STRIDE | Threat | L/I | Mitigations | Residual |
|---|---|---|---|---|---|
| T-C1 | T/E | Malicious dependency (typosquat, compromised maintainer, install scripts) runs in CI or ships in the image | M/H | SR-CI-1 frozen lockfile, pnpm built-dependency allowlist, `minimumReleaseAge`; SR-CI-2/3/4 scans; prune per app | Medium (inherent to npm) |
| T-C2 | E | App workflow compromise -> `INFRA_PAT` -> arbitrary manifests in cluster | L/H | SEC-007 mitigations; SR-CI-7 | Medium (shared GitOps repo with cluster-wide Argo remains) |
| T-C3 | T | Image tag replaced in the registry (OCIR) after review | L/M | SR-GO-3 deploy by digest only (the control); SR-REG-1 tags are mutable (OCI API does not support immutability); retention keeps the deployed and previous digests; seed asserts an identical digest; Trivy scans by digest; no `:latest` | Low |
| T-C4 | I | Secrets leaked into logs, images or git | L/H | SR-CI-5 secret scanning + push protection; no secrets as build args; `.dockerignore` | Low |
| T-C5 | E | `pull_request_target` or untrusted PR code with secrets | L/H | SR-CI-7: PR CI uses `pull_request` only, no secrets, `permissions: contents: read` | Low |
| T-C6 | R | Unreviewed changes reach production | L/M | PR merges are a human gate; prod promotion from `main` only; Cybersec gate | Low |
| T-C7 | E/T | Shared-token blast radius (DEC-0014-A): the synit push token leaks from any project (synit or portfolio repo secrets, infra secrets, cluster) and is used to push or delete images in every repository of the tenancy | L/H | SR-REG-2 secret confinement; SR-REG-5 rotation; deploy by digest limits a push to "no effect until a bump"; OCI Audit. Section 4.3: IaC scope is `manage repos` only (no Object Storage, no IAM) | Medium, **owner-accepted 2026-11-29 (DEC-0014-A)** |
| T-C8 | I/E | Push-capable token stored in the cluster as `ocir-pull` (AS-11): a pod or user able to read Secrets in `apps`, or a compromised infra workflow, gets push and delete on all repos | L/H | SR-REG-3 (pull with the existing read-only `k8s-pull-user` instead, recommended); SR-REG-4 RBAC and no automount; `automountServiceAccountToken: false` (SR-K8S-1) | Medium as decided; Low with SR-REG-3 |
| T-C9 | D/T | Retention job deletes a deployed or previous digest (bug, wrong input) or its API key is abused to delete all images | L/H | SR-REG-6 keep-set from the infra kustomization and its `git log`, dry run for 2 runs, delete by digest only; `maxUnavailable: 0` keeps running pods; GHCR copies kept 30 days | Low |
| T-C10 | T | Seed copy GHCR -> OCIR ships a different image than the one reviewed and deployed | L/M | SR-REG-7 copy by digest, `imagetools inspect` asserts the identical digest, Trivy on the copy | Low |
| T-C11 | I | Ephemeral PR workflow (untrusted branch code) gets registry credentials | L/H | SR-REG-8 `ephemeral.yml` secretless: baseline rebuilt from the production commit (DEC-0014-B), `ci.yml` fails on `secrets.OCIR_`/`secrets.OCI_CLI_` outside the allowed jobs | Low |
| T-C12 | R | Registry writes not attributable: one user shared by two projects | M/L | OCI Audit logs the user and source IP but not the project; SR-REG-9 checks Audit on each rotation | Low (accepted with DEC-0014-A) |

## 6. Security requirements per story area

Each requirement is testable. "Feeds" maps to the candidate features of docs/scope/dynamic-portfolio-api.md section 7 (F1 monorepo, F2 API+DB, F3 bucket, F4-F8 sections, F9 deploy/wiring). Stories reference these IDs in their proposal's security section.

### 6.1 API hardening (F2)

- **SR-API-1** A global middleware (registered before routing, not per-controller decorators) answers any method other than `GET`, `HEAD`, `OPTIONS` on any path, including unknown paths and `/healthz`, `/readyz`, with `405` problem+json and `Allow: GET, HEAD, OPTIONS`. `X-HTTP-Method-Override` and `_method` are ignored. Test: integration test iterates POST/PUT/PATCH/DELETE/TRACE/CONNECT x every path + one unknown path.
- **SR-API-2** Body parsing disabled (`NestFactory.create(AppModule, { bodyParser: false })`); requests with a body to GET are ignored. No file upload modules, no Swagger UI or `/docs` endpoint in production.
- **SR-API-3** HTTP server limits: `headersTimeout` 10 s, `requestTimeout` 10 s, `keepAliveTimeout` 5 s, `maxHeaderSize` default (16 KB) or lower; graceful shutdown hooks enabled.
- **SR-API-4** `X-Request-Id`: accept the incoming value only if it matches `^[A-Za-z0-9._-]{1,64}$`, else generate a UUID; never echo other request headers.
- **SR-API-5** One exception filter: problem+json with generic `title`/`detail` from a fixed map; no stack traces, SQL text, driver codes, file paths or env values in responses; full error logged server-side with `requestId` (redacted per SR-SEC-4). DB connection errors -> 503 + `Retry-After`.
- **SR-API-6** No raw SQL with interpolation: forbid `sql.raw(` (Drizzle) / `query(` with template strings (TypeORM) in `apps/api/src` via a Semgrep or lint rule; queries take no request-derived input.
- **SR-API-7** Responses are built by explicit mappers from entity to contract DTO (allowlist of fields); integration tests validate every 200 against docs/api/openapi.yaml with `additionalProperties: false` (NFR-M2).
- **SR-API-8** Response headers on every response: `X-Content-Type-Options: nosniff`, `Content-Type: application/json; charset=utf-8` (or `application/problem+json`), no `X-Powered-By` (`app.getHttpAdapter().getInstance().disable('x-powered-by')`), no CORS headers (NFR-S1). Health: `Cache-Control: no-store`. No new header library is needed for a JSON-only internal API.
- **SR-API-9** Seed validation in the migrator (fails the Job, so the rollout stops): every image `url` starts with `ASSETS_BASE_URL`, exactly `https://objectstorage.us-phoenix-1.oraclecloud.com/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/` (D-221-6), and ends in `.webp|.avif|.png|.jpg|.jpeg`; `githubUrl`/`liveUrl` are `https://` absolute URLs or null; text fields are plain text (reject `<` followed by a letter, and control characters except newline); lengths match the contract `maxLength`. Mirror the URL rules as DB `CHECK` constraints (DBA).
- **SR-API-10** The API never fetches URLs, never reads files from request input, has no outbound HTTP besides OTLP.

### 6.2 DB role least privilege (F2 with infra provisioning in F9)

- **SR-DB-1** Two roles:
  - `eobryandev_portifolio_app` (existing owner): used only by the migrator Job.
  - `eobryandev_portifolio_ro` (new, name per DBA): `LOGIN NOINHERIT CONNECTION LIMIT 10`, used by the runtime API.
- **SR-DB-2** Grants for the read-only role (provisioned in `provision-portfolio.yaml`, ns databases, password generated imperatively like `portfolio-db`):
  ```sql
  GRANT CONNECT ON DATABASE "eobryandev-portifolio" TO eobryandev_portifolio_ro;
  GRANT USAGE ON SCHEMA public TO eobryandev_portifolio_ro;
  GRANT SELECT ON ALL TABLES IN SCHEMA public TO eobryandev_portifolio_ro;
  ALTER DEFAULT PRIVILEGES FOR ROLE eobryandev_portifolio_app IN SCHEMA public
    GRANT SELECT ON TABLES TO eobryandev_portifolio_ro;
  -- readiness check "migrations applied" needs read access to the migrations table
  -- (Drizzle: schema "drizzle", table "__drizzle_migrations"); grant USAGE + SELECT there too.
  ```
  No `INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER`, no sequence `USAGE`, no `CREATE` on any schema, no `TEMP`.
- **SR-DB-3** Role settings for the read-only role in this database: `default_transaction_read_only = on`, `statement_timeout = '5s'`, `idle_in_transaction_session_timeout = '10s'`, `lock_timeout = '2s'`. Owner role keeps `statement_timeout = '30s'`; migrator sets `lock_timeout` per session.
- **SR-DB-4** `REVOKE ALL ON DATABASE "eobryandev-portifolio" FROM PUBLIC;` and `REVOKE CREATE ON SCHEMA public FROM PUBLIC;` (idempotent) (SEC-006).
- **SR-DB-5** Connections use TLS: `sslmode=require` minimum in `DATABASE_URL` (CNPG serves TLS by default). `verify-full` requires copying the CNPG CA (`pg-main-ca`) into ns apps; optional.
- **SR-DB-6** Test: integration test (CI Postgres) creates both roles with the same grants and asserts that the runtime role gets `permission denied` / `read-only transaction` for INSERT, UPDATE, DELETE, CREATE TABLE.

### 6.3 Secrets handling across namespaces (F9)

- **SR-SEC-1** Two Secrets in ns `apps`, created imperatively and never in git:
  - `portfolio-api` -> `DATABASE_URL` of the read-only role (mounted only by Deployment `portfolio-api`).
  - `portfolio-api-migrator` -> `DATABASE_URL` of the owner role (mounted only by the migrator Job).
  Source credentials stay in ns `databases` (`portfolio-db`, new `portfolio-db-ro`).
- **SR-SEC-2** Creation procedure (infra repo `docs/runbooks/portfolio-db-credentials.md`, steps O1/O2; EOB-336): read the password with `kubectl get secret ... -o jsonpath | base64 -d` into a shell variable, pass every secret value only as `printf '%s' "$VAR" | kubectl create secret generic ... --from-file=KEY=/dev/stdin` (never `--from-literal` for a password or URL: it lands in argv and the process list), then `kubectl apply --server-side --field-manager=owner`; never `echo` the URL to the terminal or log; prefix the command with a space or `set +o history`. O1 refuses to overwrite an existing `portfolio-db-ro`. The URL uses the FQDN host `pg-main-rw.databases.svc.cluster.local` and `sslmode=require`.
- **SR-SEC-3** Rotation runbook (same file, R1-R4; EOB-336): replace the source Secret `portfolio-db-ro` -> GitOps PR bumping the generation suffix of the Job `provision-portfolio-ro-gN` (the completed Job is immutable and never re-runs, so re-running O1 alone changed the Secret but not the role) -> the new Job sets the password as a SCRAM-SHA-256 verifier computed in the pod (no plaintext in argv or in the Postgres error log) -> recreate the ns apps copy -> `kubectl rollout restart deployment/portfolio-api` (envFrom is read only at pod start). Never `kubectl exec ... psql -c "ALTER ROLE ... PASSWORD '...'"`. Rotate on suspicion of exposure and at least yearly. Residual: the copy can drift from the source; readiness fails loudly if it does.
- **SR-SEC-4** Logging redaction: the API never logs `DATABASE_URL`, connection config, or `pg` error objects verbatim (strip `connectionString`, `password`); boot logs print host and database name only. Unit test on the logger/redactor.
- **SR-SEC-5** The web has no secrets. `API_BASE_URL`, `ASSETS_BASE_URL` are non-secret; `API_BASE_URL` is never prefixed `NEXT_PUBLIC_`; the content client imports `server-only`.
- **SR-SEC-6** No secrets in Docker build args, image layers or GitHub Actions logs; `ASSETS_BASE_URL` (non-secret) is the only build arg.
- **SR-SEC-7** External Secrets Operator / reflector is not required for two Secrets; revisit if the number of cross-namespace copies grows (would be a new component, escalated then).

### 6.4 NetworkPolicy (F9, infra repo `k8s/apps/apps/portfolio/`)

Policies select portfolio pods only (no namespace-wide default-deny, which would break palpitai). Note: NetworkPolicy matches pod IPs and container ports after Service DNAT, so rules use pod selectors and target ports (3000, 3001), not Service port 80.

- **SR-NET-1** `portfolio-api` (podSelector `app: portfolio-api`, policyTypes Ingress+Egress):
  - Ingress: from `app: portfolio-web` (same ns) TCP 3001. Kubelet probes: verify on K3s/kube-router that node-originated probe traffic is allowed; if not, add an ipBlock for the node subnet `10.0.0.0/24` on TCP 3001.
  - Egress: DNS to `kube-system` (k8s-app: kube-dns) UDP/TCP 53; `databases` ns pods `cnpg.io/cluster: pg-main` TCP 5432; `monitoring` ns otel collector TCP 4317. Nothing else (no internet, no IMDS).
- **SR-NET-2** Migrator Job (podSelector `app: portfolio-api-migrate`): Ingress none; Egress DNS + pg-main 5432 + OTel collector (ns `monitoring`, `app.kubernetes.io/name=opentelemetry-collector`, TCP 4317) for its traces/logs. pg-main side: ns `databases` has no NetworkPolicy yet (SR-NET-5 open, verified 2026-12-03), so its ingress admits the migrator by default.
- **SR-NET-3** `portfolio-web`:
  - Ingress: from Traefik pods (ns `kube-system`, `app.kubernetes.io/name: traefik`) TCP 3000, plus probe allowance as in SR-NET-1.
  - Egress: DNS; `app: portfolio-api` TCP 3001; otel collector TCP 4317; TCP 443 to `0.0.0.0/0` **except** `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10` (bucket fetches for the optimizer, Google Fonts are self-hosted at build). Vanilla NetworkPolicy cannot filter by FQDN; `remotePatterns` is the host-level control.
- **SR-NET-4** QA/DevOps test: from an ephemeral pod without the web label, `curl portfolio-api.apps.svc.cluster.local` times out; from the web pod, `curl http://169.254.169.254/` times out; API pod cannot reach `https://example.com`.
- **SR-NET-5** (infra recommendation, not blocking) NetworkPolicy in ns `databases` allowing 5432 to pg-main only from `apps` (portfolio and palpitai pods), the CNPG operator, and monitoring scrapes.

### 6.5 Public bucket (F3)

- **SR-BKT-1** Terraform: `access_type = "ObjectReadWithoutList"` (never `ObjectRead`, which allows listing); `versioning = "Enabled"`; no `oci_objectstorage_preauthrequest` resources for this bucket (no write or list PARs); `object_events_enabled` optional. Cybersec reviews the `terraform plan` output at the infra gate.
- **SR-BKT-2** Write access: only the owner's personal OCI identity (accepted exception for the Terraform pipeline identity: RISK-EOB-255 in `exceptions.md`). No IAM user, API key, customer secret key or PAR for the apps (ADR 0003). SEC-002 fixed so no service identity can write here. Optionally a policy statement restricting `OBJECT_CREATE`/`OBJECT_OVERWRITE` on this bucket to an owner group.
- **SR-BKT-3** CORS: none needed and none configured. With ADR 0009 B the browser never talks to the bucket; `<img>` from a cross-origin URL does not need CORS either. Do not set `crossOrigin` on images.
- **SR-BKT-4** Content types: every upload sets an explicit `--content-type` from the allowlist `image/webp`, `image/avif`, `image/png`, `image/jpeg`; never `image/svg+xml`, `text/html`, `application/octet-stream`. Keys follow `portfolio-eobryandev-2.0/<kind>/<slug>.<hash8>.<ext>` (D-221-6); a changed image gets a new key (cache busting, NFR-F3). Optional object metadata `Cache-Control: public, max-age=31536000, immutable`.
- **SR-BKT-5** Strip EXIF/XMP/GPS metadata before upload (e.g. re-encode); originals <= 500 KB.
- **SR-BKT-6** Upload checklist in the infra README: only curated public assets; never documents, backups, CVs with phone/address, or anything not referenced by the seed. `eobryandev` is shared by the owner's projects (one prefix each, D-221-6), and public read covers every object in it. Removing an object means deleting all its versions (versioning keeps previous versions 30 days). Periodic review: owner lists the bucket with their own credentials, flags any key outside a known project prefix and compares this project's keys with seed URLs.
- **SR-BKT-7** Recovery: defacement is reverted by restoring the previous object version; content keys in the seed stay the same.

### 6.6 SSRF and image optimizer (F1 for the Next upgrade, F7/F4 for config)

- **SR-IMG-0** Next.js at a version with no open high/critical advisory (>= 16.4.1 at scan time) and `sharp >= 0.35.5` in the standalone image (verify the `@img/sharp-linux-arm64` binary is present; a missing binary fails silently into errors).
- **SR-IMG-1** `images.remotePatterns` has exactly one entry: `{ protocol: 'https', hostname: 'objectstorage.us-phoenix-1.oraclecloud.com', port: '', pathname: '/n/axidysriu3ae/b/eobryandev/o/portfolio-eobryandev-2.0/**', search: '' }` derived from `ASSETS_BASE_URL`. No `images.domains`, no wildcard hostnames, no `http`. Build fails if `ASSETS_BASE_URL` is missing or not `https://`.
- **SR-IMG-2** `dangerouslyAllowSVG: false` (default, keep explicit), `contentDispositionType: 'attachment'` (default), `contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;"`.
- **SR-IMG-3** `maximumRedirects: 0` (the bucket never redirects; prevents redirect-based SSRF to internal addresses).
- **SR-IMG-4** Bound the cache-key space: `qualities: [75]` (or the one value used), `deviceSizes` and `imageSizes` reduced to the sizes the layout actually needs (e.g. 5-6 values), `formats: ['image/avif', 'image/webp']`, `minimumCacheTTL >= 2592000` (NFR-F3). `localPatterns` limited to the bundled fallback paths.
- **SR-IMG-5** Optimizer cache dir (`.next/cache/images`) on an `emptyDir` with `sizeLimit: 256Mi` (works with `readOnlyRootFilesystem: true`); pod `ephemeral-storage` limit set.
- **SR-IMG-6** Tests: `/_next/image?url=https://example.com/x.png&w=640&q=75` -> 400; `url=http://169.254.169.254/` -> 400; non-configured `w` or `q` -> 400; allowed bucket image -> 200 with `image/avif|webp` and long `Cache-Control`.
- **SR-WEB-1** `poweredByHeader: false`, `productionBrowserSourceMaps: false`; remove `allowedDevOrigins` from production builds or keep it dev-only.
- **SR-WEB-2** No `dangerouslySetInnerHTML` with API content (Biome/Semgrep rule); external links keep `rel="noopener noreferrer"`; links render only if `https://`.
- **SR-WEB-3** No Server Actions (`'use server'`), no `rewrites`, no proxy/middleware that forwards to user-provided hosts in this epic; any future addition needs Cybersec review.
- **SR-WEB-4** The content client builds URLs only from `API_BASE_URL` + fixed paths; it never forwards incoming headers (except `traceparent`) and never uses request data in URLs.

### 6.7 Rate limiting (F9)

- **SR-RL-1** Cloudflare rate limiting rule (the zone's plan includes at least one): `/_next/image*` per client IP, e.g. 60 requests per 10 s, action "block" for 60 s. Thresholds tuned by DevOps after a baseline; documented as code or as a recorded setting.
- **SR-RL-2** Origin-side safety net that does not depend on client IP (client IP is a Cloudflare edge IP behind the TCP LB): Traefik `InFlightReq` middleware on the portfolio IngressRoute (e.g. `amount: 50`) plus pod CPU/memory limits (NFR-C3).
- **SR-RL-3** API: no rate limiting needed with ADR 0008 A (NetworkPolicy + single caller). If ADR 0008 B or C is chosen, mandatory: Cloudflare rule on the API path, Traefik `RateLimit` keyed on `CF-Connecting-IP` (only safe once SEC-003 is fixed), and an app-level limiter; plus a Cybersec review before exposure.
- **SR-RL-4** Effectiveness depends on SEC-003: without origin lockdown, all edge limits are bypassable.

### 6.8 GitOps and Argo (F9)

- **SR-GO-1** Dedicated Argo `Application` for portfolio (ADR 0004 detail 1) under a dedicated `AppProject` `portfolio`: `sourceRepos` = the infra repo, `destinations` = ns `apps` only, `clusterResourceWhitelist: []`, `namespaceResourceWhitelist` limited to Deployment, Service, Job, NetworkPolicy, ConfigMap, IngressRoute, Middleware (Traefik). Remove `apps/portfolio` from the root-app kustomization accordingly.
- **SR-GO-2** Migrator Job as PreSync hook with `activeDeadlineSeconds: 300`, `backoffLimit: 2`, `ttlSecondsAfterFinished`, `hook-delete-policy: BeforeHookCreation`.
- **SR-GO-3** Images referenced by digest only (kustomize `images[].digest`; OCIR tags are mutable, SEC-017), `:latest` no longer pushed; `imagePullPolicy: IfNotPresent` with digests.

### 6.9 Container and pod hardening (F1 Dockerfiles, F9 manifests)

- **SR-K8S-1** For web, api, migrator: `securityContext` with `runAsNonRoot: true`, `runAsUser: 1001`, `allowPrivilegeEscalation: false`, `capabilities: { drop: [ALL] }`, `seccompProfile: { type: RuntimeDefault }`, `readOnlyRootFilesystem: true` (emptyDir for `/tmp` and the Next cache); `automountServiceAccountToken: false`; dedicated ServiceAccounts with no RBAC bindings.
- **SR-K8S-2** Resource requests/limits per NFR-C2/C3 plus `ephemeral-storage` limits.
- **SR-K8S-3** Namespace `apps`: Pod Security Admission labels `pod-security.kubernetes.io/warn=restricted` and `audit=restricted` (not `enforce`, to avoid breaking palpitai).
- **SR-K8S-4** Images: multi-stage, base pinned by digest, non-root user, no package managers or shells added, runtime image without dev dependencies, `drizzle-kit` (or other migration CLI) only in the migrator image; prefer programmatic migrations (`drizzle-orm/node-postgres/migrator`) so even the migrator does not ship drizzle-kit.
- **SR-K8S-5** `.dockerignore` per app (SEC-010); `turbo prune --docker` so images contain only their workspace slice.

### 6.10 CI scanning requirements (F1, owned with DevOps)

| ID | Requirement | Trigger | Blocking policy |
|---|---|---|---|
| SR-CI-1 | Dependency hygiene: `pnpm install --frozen-lockfile`; `onlyBuiltDependencies` allowlist (pnpm 10 blocks other install scripts); `minimumReleaseAge` (e.g. 1440 min) in `pnpm-workspace.yaml`; no `latest` ranges; Dependabot or Renovate for npm, Docker base images and GitHub Actions | every PR | lockfile drift fails |
| SR-CI-2 | Dependency scan (SCA) of the lockfile: `pnpm audit --audit-level=high --prod` at minimum, preferably OSV-Scanner or GitHub Dependabot alerts | every PR + daily on `main` | prod deps: fail on high/critical with an available fix; dev deps: fail on critical, report high |
| SR-CI-3 | Container image scan (e.g. Trivy) of `portfolio-web`, `portfolio-api`, `portfolio-api-migrator` before push; SBOM (CycloneDX/SPDX) attached as artifact | build workflows + weekly re-scan of the deployed tags | fail on fixable high/critical OS or library vulns |
| SR-CI-4 | SAST: CodeQL (JavaScript/TypeScript) or Semgrep with the TS/Node/Nest/Next rulesets plus the custom rules of SR-API-6 and SR-WEB-2 | every PR | fail on high; medium reported |
| SR-CI-5 | Secret scanning: gitleaks (full history on first run, diff on PRs) and GitHub secret scanning with push protection | every PR + push | fail on any finding |
| SR-CI-6 | IaC/manifest scan (e.g. Trivy config or Checkov) on Dockerfiles and the portfolio k8s manifests; Terraform plan reviewed manually by Cybersec for the bucket | infra PRs, app Dockerfile changes | fail on high (privileged, root, missing securityContext) |
| SR-CI-7 | Workflow hardening: actions pinned by SHA; top-level `permissions: contents: read`, `packages: write` only in the build job; PR CI uses `pull_request` (never `pull_request_target`) and no secrets; `INFRA_PAT` fine-grained and only in the bump job behind a GitHub `environment`; bump job asserts the diff touches only `k8s/apps/apps/portfolio/kustomization.yaml` | all workflows | review checklist |
| SR-CI-8 | Exceptions: an unfixable high/critical is recorded in `docs/security/exceptions.md` with advisory ID, reachability analysis, expiry date and the user's explicit acceptance (Cybersec cannot waive) | as needed | without acceptance, the gate is FAIL |

Tool names above are suggestions; any tool not already in the stack is a new CI dependency and DevOps escalates the choice.

### 6.11 Headers and CSP (F4-F9, web)

- **SR-HDR-1** CSP on HTML responses (via `next.config.ts` `headers()`), starting in `Content-Security-Policy-Report-Only`, validated in the ephemeral environment (ADR 0012) and for a short period in production, then enforced (ADR 0013):
  ```
  default-src 'self';
  script-src 'self' 'unsafe-inline';          (or nonce-based, see DECISION D3)
  style-src 'self' 'unsafe-inline';           (Tailwind/GSAP inline styles)
  img-src 'self' data: blob:;                  (images come through /_next/image; add the bucket host only if ADR 0009 A)
  font-src 'self';                             (next/font self-hosts Geist)
  connect-src 'self';
  object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none';
  upgrade-insecure-requests
  ```
  If Spline (`@splinetool/react-spline`, currently a dependency but not used in src/) is introduced, add `https://prod.spline.design` to `connect-src`, `'wasm-unsafe-eval'` to `script-src` and `worker-src blob:` after verifying in report-only mode. Otherwise remove the unused dependency (smaller attack surface).
- **SR-HDR-2** Other web headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` (ADR 0013; `interest-cohort` dropped, the FLoC feature no longer exists), `Cross-Origin-Opener-Policy: same-origin`. HSTS is set at Cloudflare (SEC-013) and optionally by the app (`max-age=31536000`).
- **SR-HDR-3** `/healthz`, `/readyz` on the web are public through the IngressRoute: minimal body (`{status}`), `Cache-Control: no-store`, no version or dependency info.
- **SR-HDR-4** Test: QA checks headers on `/` and `/_next/image` in the ephemeral environment (ADR 0012) and production (assertions in `production-smoke.spec.ts`).

### 6.12 Observability and repudiation (F2, F9)

- **SR-OBS-1** No secrets, visitor IPs or user agents in application logs (NFR section 5); traces do not record `db.statement` with parameters beyond what OTel pg instrumentation does by default (no user input exists, acceptable).
- **SR-OBS-2** Alerts of NFR section 5 cover availability; add one security signal: rate of `405` responses on the API (> 0 means something in the cluster is probing it) as a warning.
- **SR-OBS-3** OCI Audit (default, 365 days) is the record of bucket writes; git history is the record of content changes.

### 6.13 Container registry OCIR (story EOB-214, ADR 0014)

| ID | Requirement | Owner | Verification |
|---|---|---|---|
| SR-REG-1 | Three OCIR repositories in `registry.tf`, `is_public = false`; tags are mutable (`is_immutable` rejected by the OCI API, owner-accepted), so deploy by digest only is the control; no users, groups or policies in that file; no auto-create on push | DevOps (infra gate: owner applies) | `terraform plan` reviewed by Cybersec |
| SR-REG-2 | `OCIR_*` referenced only by the push jobs of `web-image.yml`/`api-image.yml` (called from the `main` deploy workflows, explicit `secrets:`, no `secrets: inherit`); `OCI_CLI_*` only by `ocir-retention.yml`; `ci.yml` fails on any other reference; `docker/login-action` pinned by SHA, password via stdin | DevOps | `ci.yml` check output, PR review |
| SR-REG-3 | `ocir-pull` is fed from the read-only synit `k8s-pull-user` (`read repos`), not from the push user (SEC-015). Until the owner confirms, the push token in the cluster is the accepted state of DEC-0014-A | Owner decision, then DevOps (EOB-326) | Owner confirmation; `docker push` with the pull credential must be denied (owner test) |
| SR-REG-4 | `ocir-pull` exists only in ns `apps`, is created by role `ocirpull` with `no_log: true` and never in git; referenced only via `imagePullSecrets` of the portfolio ServiceAccounts; no Role/RoleBinding grants `get`/`list` on Secrets in `apps` to app ServiceAccounts; `automountServiceAccountToken: false` | DevOps | Manifest review; `kubectl auth can-i get secrets -n apps --as system:serviceaccount:apps:portfolio-web` = no |
| SR-REG-5 | Rotation: auth token and retention API key every 90 days and on suspicion (create the second token first, update synit and portfolio and infra secrets, re-run `ocirpull`, delete the old one); a calendar reminder exists. Rotation is done through synit Terraform, since it manages the tokens | Owner | Rotation date recorded in the Linear story |
| SR-REG-6 | Retention keeps the 10 newest tags plus the deployed and previous digests from the infra kustomization and its `git log`, deletes by digest only, dry run for the first 2 runs, never by "not pulled in X days" | DevOps | Dry-run logs reviewed by QA before enabling deletes |
| SR-REG-7 | Seed copies by digest from GHCR to OCIR, asserts the identical digest, runs Trivy with the `web-image.yml` thresholds; GHCR packages kept 30 days for rollback | DevOps | Seed run log |
| SR-REG-8 | `ephemeral.yml` stays secretless (no `OCIR_*`, `OCI_CLI_*`, `INFRA_PAT`); baseline rebuilt from the production commit (DEC-0014-B) | DevOps | `ci.yml` check; workflow review |
| SR-REG-9 | Before production: owner completes the 3 console steps of section 4.3 and records the result; if the push user has more than `manage repos`, the gate is FAIL until it is reduced or a dedicated repos-only user is created | Owner, Cybersec verifies | Linear comment on EOB-325 |

## 7. Requirement map per candidate feature

| Feature | Requirements |
|---|---|
| Hotfix (before the epic) | SEC-001 / SR-IMG-0 |
| F1 Monorepo foundation | SR-CI-1..8, SR-K8S-4/5, SR-WEB-1, SEC-009, SEC-010 |
| F2 API and DB foundation | SR-API-1..10, SR-DB-1..6, SR-SEC-4, SR-OBS-1/2 |
| F3 Image bucket | SR-BKT-1..7, SEC-002 |
| F4 Hero, F7 Projects (images) | SR-IMG-1..6, SR-WEB-2, SR-API-9 (seed URLs) |
| F5, F6, F8 sections | SR-WEB-2, SR-WEB-4, SR-API-9 |
| F9 Deploy and wiring | SR-SEC-1..3/5/6, SR-NET-1..4, SR-GO-1..3, SR-K8S-1..3, SR-RL-1/2, SR-HDR-1..4, SEC-003, SEC-007, SEC-008, SEC-013 |
| EOB-214 registry move (ADR 0014) | SR-REG-1..9, SR-GO-3, SEC-015, SEC-016 |
| Infra backlog (not blocking) | SR-NET-5, SEC-011, SEC-012 |

## 8. Residual risk (after all requirements)

| Risk | Level | Why it remains | Owner of acceptance |
|---|---|---|---|
| Zero-day in Next.js/sharp on a public unauthenticated endpoint | Medium | Framework has a high advisory cadence in 2026; mitigated by fast patching, pod hardening, egress policy | User (inherent to the stack) |
| npm supply-chain compromise | Medium | Inherent; reduced by lockfile, release-age delay, scans | User (inherent) |
| Shared GitOps repo + cluster-wide root-app | Medium | A leaked `INFRA_PAT` can still edit any path in the infra repo; AppProject only limits the portfolio Application | User |
| Origin bypass of Cloudflare | High until D2 is decided | Pre-existing infra exposure | User (D2) |
| `script-src 'unsafe-inline'` (if chosen) | Low | No user input, no cookies, no auth on the site; XSS impact limited to defacement | User (D3) |
| Single-instance shared Postgres | Low (security), Medium (availability) | Web fallback absorbs outages | Already accepted in ADR 0002 |
| Read-only role password drift between namespaces | Low | Imperative copies; readiness fails loudly | DevOps |
| Shared synit OCIR credential (T-C7, T-C8, T-C12) | Medium (Low for T-C8 with SR-REG-3) | One token, two projects, tenancy-wide `manage repos`; push-capable token in the cluster as decided | **Owner, accepted 2026-11-29 (DEC-0014-A)**. Review at the first rotation (90 days) or earlier if SR-REG-9 finds a broader scope; later step: dedicated repos-only push user per project plus read-only pull user |

## 9. Assessment of proposed ADRs 0005-0010

| ADR | Option security impact | Security preference |
|---|---|---|
| 0005 ORM | **A Drizzle**: smallest runtime dependency tree, SQL-first query builder with parameterization, programmatic migrator possible (no CLI in images); risk is `sql.raw` misuse (SR-API-6). **B TypeORM**: larger dependency surface and decorator metadata, past SQLi advisories in query helpers, heavier image. **C Prisma**: safe query API, but a native engine binary per platform enlarges the image and the scanning surface. | **A** |
| 0006 Test runner | Dev-only, not in images. A adds `@swc/core` (native binary) and `unplugin-swc`; B/C add Jest's larger dev tree. One runner = one set of dev deps to audit. | **A** (low impact) |
| 0007 Web consumption | **A**: API stays private, no CORS, DB load bounded by the data cache, stale-on-error survives outages. **B**: every page view reaches the shared DB, so a flood (worse with SEC-003) becomes a DoS on pg-main shared with palpitai. **C**: forces a public API with CORS, rate limiting and bot traffic; largest surface. | **A** (strong) |
| 0008 API exposure | **A**: no internet attack surface; FR-8 enforced by network and app. **B/C**: require SR-RL-3, WAF rules, CORS policy, a separate security review; C also risks path confusion with Next routes. | **A** (strong) |
| 0009 Image delivery | **A** (`unoptimized`, direct bucket URL): no server-side fetch, so no SSRF/RCE surface in the optimizer; costs performance (no resizing, no CDN), exposes bucket URLs in HTML (non-secret). **B** (optimizer): best performance and CDN caching, but `/_next/image` is a public endpoint that fetches remotely and decodes untrusted-format images in-process, and it carries 2 critical RCE and 1 high SSRF advisory in the deployed version. **C** (Cloudflare asset subdomain): no optimizer surface, but needs Cloudflare Origin Rules/Worker and DNS changes (more infra, more config to get wrong); no resizing unless combined with B. | **B, conditional** on SR-IMG-0..6 and SEC-003; otherwise **A**. Real trade-off, see D4 |
| 0010 Versioning | No material security difference. A keeps health endpoints outside the prefix; if C of 0008 is ever chosen, `/healthz`/`/readyz` of the API must not be routed publicly. | **A** (neutral) |
| 0004 details | PreSync migrator and a dedicated Application are good; add the AppProject restrictions (SR-GO-1) and Job bounds (SR-GO-2). | Accept with SR-GO-* |

## 10. Recommendations to Architect (suggested ADR and doc edits; Cybersec does not edit them)

1. **ADR 0002**: replace the "Open for Cybersec/DBA" consequence with a decision: runtime uses a read-only role (SR-DB-1..4); owner role only in the migrator; add `REVOKE ... FROM PUBLIC` and `sslmode=require`. Pool and connection limit for the read-only role: 10.
2. **ADR 0003**: add "No identity other than the owner may write to this bucket; the backup service policy is scoped to `pg-backups` first (SEC-002)", the content-type allowlist (SR-BKT-4), metadata stripping (SR-BKT-5), "no CORS configuration" (SR-BKT-3) and "no PARs".
3. **ADR 0004**: add the AppProject `portfolio` with namespace and kind whitelists (SR-GO-1), Job bounds (SR-GO-2), image digests and dropping `:latest` (SR-GO-3), the bump-diff assertion and fine-grained `INFRA_PAT` (SEC-007).
4. **ADR 0005**: add "programmatic migrations; no migration CLI in runtime images; raw SQL banned by a lint/SAST rule".
5. **ADR 0008**: move the NetworkPolicy from "optional hardening" to the decision (SR-NET-1/2/3), and list SR-RL-3 as preconditions for any future B/C.
6. **ADR 0009**: make B conditional on SR-IMG-0 (patched Next, sharp) and add SR-IMG-1..5 to the decision text (exact `remotePatterns`, `maximumRedirects: 0`, bounded sizes/qualities, SVG disabled, bounded cache dir); note that the bucket namespace also appears in `/_next/image?url=` (non-secret).
7. **overview.md section 6/8**: two Secrets (`portfolio-api` read-only, `portfolio-api-migrator` owner) instead of one; add NetworkPolicies for web and migrator, not only the API; add `securityContext` and `automountServiceAccountToken: false` to all three workloads; add a Traefik `InFlightReq` middleware to the web IngressRoute.
8. **nfr.md section 6**: NFR-S7 becomes mandatory; add NFR rows for CSP (SR-HDR-1), optimizer hardening (SR-IMG-*), CI scan policy (SR-CI-2..5, SR-CI-8) and origin lockdown (SEC-003).
9. **openapi.yaml**: add `maxItems` bounds to `categories`, `skills`, `entries`, `projects` (consistency with other arrays); state in the description that `X-Request-Id` is accepted only when it matches `^[A-Za-z0-9._-]{1,64}$`; state that `Image.url` is restricted to the configured bucket prefix (enforced in seed validation and DB constraints).
10. **Scope / epic**: schedule SEC-001 as an immediate hotfix and remove the unused `@splinetool/react-spline` dependency if no story uses it.

## 11. Production security gate criteria (per feature)

Cybersec issues PASS only with this evidence; otherwise FAIL with the open items:

1. CI run on the `main` build of the feature: SCA, image scan, SAST and secret scan reports attached, no open high/critical without a user-accepted exception (SR-CI-8).
2. The feature's SR-* items from section 7 verified (test names, manifest diffs, or command output), including SR-NET-4 and SR-IMG-6 tests where applicable.
3. For F3: reviewed `terraform plan` showing `ObjectReadWithoutList` and no PARs, and SEC-002 applied.
4. For F9: header check output (SR-HDR-4), Cloudflare settings evidence (SEC-013), and the D2 outcome (fixed or accepted by the user).
5. SEC-001 closed (Next and sharp at patched versions) before any production promotion in this epic. Met 2026-11-28 (section 4.1).

## 12. Decisions for the user

- **D1** SEC-001 path: (a) immediate hotfix PR to `main` upgrading `next`/`sharp`/`postcss` and redeploying the current static site (recommended: the vulnerable endpoint is live now), (b) fold the upgrade into the F1 monorepo feature (exposure continues until F1 ships), (c) temporarily set `images.unoptimized: true` in a hotfix to disable the optimizer until the upgrade.
- **D2** Origin lockdown (SEC-003): (a) restrict security-list ingress 80/443 to Cloudflare IP ranges (Terraform, infra gate, must track Cloudflare range changes; affects all apps), (b) Cloudflare Authenticated Origin Pulls with mTLS enforced in Traefik (no IP list to maintain; requires TLSOption on every IngressRoute), (c) accept the bypass risk. Recommendation: (b), or (a) if simpler to operate.
- **D3** CSP script policy: (a) `script-src 'self' 'unsafe-inline'` with all other directives strict (keeps the home route cacheable; adequate because the site has no user input, cookies or auth), (b) nonce-based strict CSP (forces dynamic rendering of every page, more CPU, may affect NFR-P3). Recommendation: (a), revisit when an admin or any user input is introduced.
- **D4** ADR 0009 from the security angle: (a) B optimizer, accepted only with SR-IMG-0..6 and D2 resolved (recommended for performance), (b) A `unoptimized` direct URLs (smallest attack surface, worse LCP/bandwidth).
