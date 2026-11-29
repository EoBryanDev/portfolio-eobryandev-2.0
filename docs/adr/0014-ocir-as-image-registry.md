# 0014 - OCIR as the image registry

- Status: accepted (owner, 2026-11-29). Supersedes the registry part of ADR 0004 (the image list and its `ghcr.io` URLs). Owner decisions: OCIR for all images; **private** repositories; the web move is part of story EOB-214; retention by a scheduled CI cleanup. Updated 2026-11-29: DEC-0014-A decided by the owner as option A (reuse the synit OCIR user and token, **owner-accepted risk**, see decision 5); DEC-0014-B decided as option A (rebuild the baseline).
- Date: 2026-11-29

## Context
- ADR 0004 recorded GHCR as a user constraint. All three images (`portfolio-web`, `portfolio-api`, `portfolio-api-migrator`) must now live in OCI Container Registry (OCIR), in private repositories.
- Today only `portfolio-web` runs. Its digest is pinned in `oci-infra:k8s/apps/apps/portfolio/kustomization.yaml` (`images[]` name/newName `ghcr.io/eobryandev/portfolio-web`, digest only). `web-image.yml` pushes with `GITHUB_TOKEN`, `web-deploy.yml` bumps the digest, and `ephemeral.yml` resolves the production baseline from that kustomization entry and pulls it from GHCR without secrets.
- Infra repo (`eobryandev-infra`, read-only check at `bc78ba2`):
  - The OCI Terraform module `terraform/modules/oci` has no registry resources and no OCIR user.
  - `iam.tf` has one CI identity: `github-cicd-eobryandev-user` in group `github-cicd-eobryandev-group`, with `manage all-resources in tenancy` and an API key. It is used for Terraform.
  - `backups.tf` has `backup_svc`, a customer secret key for the S3-compatible bucket `pg-backups`.
  - PalpitAI uses GHCR with public packages and no pull secret.
  - Cluster secrets are either imperative (`kubectl create secret`, as in the app READMEs) or created by an Ansible role fed from GitHub secrets of the infra repo (`roles/pgbackup`: values passed as base64 `--extra-vars`, idempotent `kubectl create secret`, `no_log: true`). There are no Sealed Secrets or External Secrets.
- The owner's own OCIR convention (`synit-ecommerce` `cd-production.yml`): `docker/login-action` with repository variables `OCIR_REGISTRY` and `OCIR_NAMESPACE`, repository secrets `OCIR_USERNAME` and `OCIR_PASSWORD`, no GitHub environment, images `<OCIR_REGISTRY>/<OCIR_NAMESPACE>/<name>:<sha>`. That workflow also pushes `:latest`, uses tag-pinned actions and has no scan. This project does not copy those three parts (SEC-009, SR-CI-6).
- Region: `terraform.tfvars.example` says `us-ashburn-1` (key `iad`). The real `terraform.tfvars` was not read, so the region is NOT VERIFIED. It is also NOT VERIFIED that synit is in the same tenancy and that its OCIR user exists there.

## Decision
1. **Names (the owner convention, identical in all projects):** repository variables `OCIR_REGISTRY` (for example `iad.ocir.io`) and `OCIR_NAMESPACE`; repository secrets `OCIR_USERNAME` (`<namespace>/<user>`) and `OCIR_PASSWORD` (an OCI auth token). Images: `${OCIR_REGISTRY}/${OCIR_NAMESPACE}/portfolio-web`, `.../portfolio-api`, `.../portfolio-api-migrator`. The docs write `<registry>/<ns>/...`.
2. **No GitHub environment for the push secrets.** Fork PRs never receive secrets, and only the owner and agents push branches. The extra environment would mostly add owner work. The compensating control: `OCIR_*` secrets are referenced only by the push jobs of `web-image.yml` and `api-image.yml`, called from `web-deploy.yml` and `api-deploy.yml` on `main`, and passed explicitly (no `secrets: inherit`). `ci.yml` fails if `secrets.OCIR_` appears in any other workflow, which includes `ephemeral.yml`.
3. **Our rules stay:** `linux/arm64`, short-SHA tag and no `:latest`, Trivy gate before any push, actions pinned by full SHA, deploy by digest only (`images[].digest`), the `INFRA_PAT` bump in `production-gitops`, the diff assertion and `concurrency: gitops-portfolio` (ADR 0004).
4. **Repositories:** a new `terraform/modules/oci/registry.tf` in the infra repo. It holds one `oci_artifacts_container_repository` per image (and no users, groups or policies), in the tenancy (root) compartment, with `is_public = false` and `is_immutable = true` (tags cannot be overwritten, which mitigates T-C3). The owner applies it under the infra gate. Do not rely on auto-create on push.
5. **Credentials (DEC-0014-A, owner decision 2026-11-29: option A, owner-accepted risk):** the owner REUSES the existing OCIR user and auth token of the synit project. No new OCI users, groups or policies are created (`ocir-cicd` and `ocir-pull` are dropped).
   - Push: that credential is the value behind `OCIR_USERNAME`/`OCIR_PASSWORD` (app repo secrets).
   - Pull: the same credential, set as infra-repo secrets `OCIR_PULL_USERNAME`/`OCIR_PULL_PASSWORD`, feeds the cluster pull secret `ocir-pull` (decision 6). This puts a push-capable token inside the cluster (namespace `apps`).
   - Cleanup: an OCI CLI API key (`OCI_CLI_*`) created for the same user, used only by the retention job (decision 7). Whether this user may delete images is NOT VERIFIED; if it cannot, the job stays in dry run and the owner decides on a dedicated user.
   - **Blast radius, stated honestly:** the scope of the synit user is NOT VERIFIED. If it is an administrator or has broad policies, one leaked token can push and delete every repository in the namespace and may reach Object Storage (including `pg-backups`) through the Swift/S3 APIs, and one leak affects every project that shares it. A pull secret in the cluster that can also push widens this further. Cybersec verifies the real scope in the threat-model task (EOB-325) and, if it is broader than repos-only, recommends a dedicated repos-only push user and a separate read-only pull user as a later step.
   - The Terraform user (`manage all-resources`) is never used for images.
6. **Cluster pull:** Secret `ocir-pull`, type `kubernetes.io/dockerconfigjson`, ns `apps`. It is created by a new Ansible role `ocirpull`, following the `pgbackup` pattern: the infra workflow `ansible.yml` reads the infra-repo secrets `OCIR_PULL_USERNAME`/`OCIR_PULL_PASSWORD`, runs an idempotent `kubectl create secret docker-registry --dry-run=client -o yaml | kubectl apply -f -`, and uses `no_log: true`. Values are never in git or logs. It is referenced by `imagePullSecrets` on the ServiceAccounts `portfolio-web` and `portfolio-api`, and on the migrator Job's ServiceAccount when EOB-265 adds it.
7. **Retention (owner: option A):** a scheduled workflow `ocir-retention.yml`, weekly plus `workflow_dispatch`. For each repo it keeps the 10 newest tags, plus the digests currently in the infra kustomization, plus the previous digest of each image (read from `git log` of that file). It deletes the rest with the OCI CLI, pinned by digest (`oci artifacts container image list/delete`), using an API key of the reused user (decision 5). The secrets have the standard CLI names `OCI_CLI_USER`, `OCI_CLI_TENANCY`, `OCI_CLI_FINGERPRINT`, `OCI_CLI_KEY_CONTENT` and `OCI_CLI_REGION`, are referenced only by this workflow, and are covered by the same `ci.yml` check. The run is dry-run by default for the first two runs and logs what it would delete. It never uses a "not pulled in X days" rule. Deleting through the registry API with the auth token would avoid the API key, but OCIR support for it is NOT VERIFIED.
8. **Ephemeral baseline without secrets (recommendation for DEC-0014-B):** `ephemeral.yml` no longer pulls the production image. It reads the production web commit from the latest infra bump commit `chore: portfolio-web <sha>` (public repo, no token), builds `apps/web` at that commit with the same Dockerfile (base images pinned by digest, frozen lockfile, GHA cache) and uses it as the baseline. If it cannot resolve the commit, it falls back to the merge-base with `main` and logs a warning. The run stays secretless. The baseline is rebuilt, so it is not byte-identical to production, but it comes from the same inputs. The spec delta in this change records the new text.

## Always Free fit (NFR table row "Object Storage capacity")
- Pricing (certain knowledge): OCIR has no service fee, and image storage is billed as Object Storage. **NOT VERIFIED:** whether this storage counts against the Always Free 20 GB, which is shared with `pg-backups` (versioned, kept 1 week), and the OCIR limits of this tenancy. Check in the console after the first push: Billing > Cost Analysis grouped by service and SKU (cost must be 0); Governance > Limits, Quotas and Usage > "Container Registry"; and the `free-tier` exporter panel "Object Storage - Storage", which must stay below 80 %.
- Size: in the worst case, with no shared layers, one commit adds about 0.7 GB (web about 204 MB arm64 local size, api and migrator at most 250 MB each). OCIR stores compressed layers and shares the base layers, so the real growth per commit is expected to be tens of MB (estimate; measure it after the first pushes).
- Budget: OCIR may use at most 5 GB. The retention set (10 + deployed + previous + 1 in flight = 13 versions per image) is about 9 GB in the worst case. So if the measured compressed size times 13 is over 5 GB, keep fewer tags (minimum 5). Without cleanup, about 30 commits per month reach 20 GB in the worst case: **retention is required.**
- Pulls happen only on pod start (`IfNotPresent`). Egress is negligible. The ephemeral baseline no longer pulls from OCIR.

## Migration of the running web image (no downtime)
1. **Infra Terraform** (registry repos only) and the **owner prerequisites** (below).
2. **Pull secret:** infra Ansible role `ocirpull` creates `ocir-pull` in `apps`. Nothing references it yet.
3. **Seed:** a one-off `workflow_dispatch` workflow `ocir-seed.yml` (in this repo, SHA-pinned) copies `ghcr.io/eobryandev/portfolio-web@<deployed digest>` to `<registry>/<ns>/portfolio-web:<sha>` registry-to-registry with `docker buildx imagetools create --tag`. It asserts that `imagetools inspect` on OCIR returns the **identical digest**, fails otherwise, and runs Trivy on the copy with the `web-image.yml` thresholds.
4. **Infra web switch (infra gate):** in `web.yaml`, the placeholder `image:` and `imagePullSecrets: [{name: ocir-pull}]` go on the `portfolio-web` ServiceAccount. In `kustomization.yaml`, `name`/`newName` move to `<registry>/<ns>/portfolio-web` with the **same digest**. The rollout keeps `maxUnavailable: 0` and `maxSurge: 1`, so a pull failure leaves the old pod serving. **Web merge freeze** on `main` starts at this merge; otherwise `web-deploy.yml` would add an orphan `ghcr.io` entry and deploy nothing.
5. **Pipeline switch:**
   - `web-image.yml`: OCIR login with `OCIR_*`, default image from the variables, `packages: write` removed.
   - `web-deploy.yml`: `IMAGE` from the variables.
   - `ephemeral.yml`: baseline per decision 8.
   - `ci.yml`: secret-reference check.
   - The first `main` push after the merge produces an OCIR digest and a bump, which ends the freeze.
6. **Retention job** (decision 7), dry run first.
7. **QA production check:** pod `imageID` equals the OCIR digest, `/readyz` returns 200, and the revert path is checked.
- **Rollback:** before step 5, `git revert` the step 4 infra commit (GHCR name, same digest; the GHCR package is kept). After step 5, revert the pipeline PR first, then the infra commit. Keep the GHCR packages for 30 days.
- API and migrator: they are pushed to OCIR from their first push (EOB-317, EOB-264, EOB-265, EOB-228), so they need no seed. Their ServiceAccounts reference `ocir-pull`.

## Owner prerequisites (pt-BR, passo a passo)
Você vai reaproveitar o usuário e o token OCIR que já usa no projeto synit. Não é preciso criar usuários novos. Esse é um risco aceito por você (veja a decisão 5).
1. **Região e namespace:** no Console OCI, abra o menu do perfil > Tenancy e copie o "Object Storage Namespace". Confirme a região (Ashburn = `iad`, então `OCIR_REGISTRY` = `iad.ocir.io`).
2. **Aprovar e aplicar o Terraform** do repo de infra: `registry.tf` com os 3 repositórios privados e imutáveis (sem usuários novos). Rode o `terraform apply` você mesmo (gate de infra).
3. **Confirmar que a credencial do synit funciona nesta tenancy:** o usuário do synit precisa ser desta mesma tenancy, e o token precisa ainda ser válido. Teste com `docker login <registry>` usando `<namespace>/<usuario>` e o token. Se o token foi perdido, gere outro em Identity > Domains > Default > Users > seu usuário > Auth tokens (ele aparece uma única vez) e atualize o synit também.
4. **GitHub do app** (`portfolio-eobryandev-2.0` > Settings > Secrets and variables > Actions):
   - Em Variables, crie `OCIR_REGISTRY` = `iad.ocir.io` e `OCIR_NAMESPACE` = o namespace.
   - Em Secrets, crie `OCIR_USERNAME` = `<namespace>/<usuario do synit>` e `OCIR_PASSWORD` = o token.
   - Para a limpeza semanal, no mesmo usuário vá em API keys > Add API key, guarde o arquivo da chave privada e o fingerprint, e crie os secrets `OCI_CLI_USER` (OCID do usuário), `OCI_CLI_TENANCY` (OCID da tenancy), `OCI_CLI_FINGERPRINT`, `OCI_CLI_KEY_CONTENT` (conteúdo da chave privada) e `OCI_CLI_REGION` = `us-ashburn-1`.
5. **GitHub do infra** (`oci-infra` > Settings > Secrets): crie `OCIR_PULL_USERNAME` e `OCIR_PULL_PASSWORD` com os mesmos valores do usuário e do token do synit. Depois rode o workflow do Ansible, que cria o secret `ocir-pull` no cluster sem mostrar os valores.
6. **Depois da migração:** apague os pacotes do GHCR depois de 30 dias e marque no calendário a troca do token a cada 90 dias. Cada usuário pode ter até 2 tokens, então crie o novo antes de apagar o antigo, e atualize todos os projetos que o usam.

## Owner decisions (2026-11-29)
- **DEC-0014-A Push and pull credential: option A, owner-accepted risk.** Reuse the existing synit OCIR user and token for CI push and for the cluster pull secret. Rejected alternatives: B (dedicated `ocir-cicd` with `manage repos` plus a read-only `ocir-pull`; the earlier recommendation) and C (one push user per project). The blast radius is in decision 5. Follow-up: Cybersec verifies the user scope (EOB-325); if it is broader than repos-only, a dedicated repos-only user is recommended later.
- **DEC-0014-B Ephemeral baseline: option A.** Rebuild the baseline from the production commit (secretless; about one extra arm64 build per PR on free runners; not byte-identical).

## Consequences
- The shared auth token and the cleanup API key must be rotated (90 days, like `INFRA_PAT`); rotating the token means updating every project that uses it. They are no longer GitHub's built-in `GITHUB_TOKEN`.
- Threat model: AS-8 (images in GHCR), TB8 (GHCR push), T-C3 (immutable tags) and a new asset (the `ocir-pull` Secret, holding a push-capable shared credential) need a Cybersec update, including the verified scope of the reused user.
- The ephemeral visual baseline is a rebuild, not the pulled production image.
