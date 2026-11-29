## ADDED Requirements

### Requirement: The API image is hardened and scanned
The API runtime image SHALL be built from `apps/api/Dockerfile` target `runtime` for `linux/arm64`, on a distroless Node 24 base pinned by digest, running as uid 1001, without a shell, package managers or dev dependencies, at most 250 MB, and the build MUST fail on any fixable HIGH or CRITICAL finding of the image scan.

#### Scenario: Image contents
- **GIVEN** the API image built by CI
- **WHEN** its filesystem and config are inspected
- **THEN** no `npm`, `npx`, `corepack`, `yarn` or `/bin/sh` exists, the user is uid 1001, the Node major version is 24 and the size is at most 250 MB

#### Scenario: Image scan gates the build
- **GIVEN** the API image built by CI
- **WHEN** Trivy scans it with severity HIGH,CRITICAL and unfixed findings ignored
- **THEN** the job fails if any finding remains
- **AND** the SBOM and the scan report are uploaded as workflow artifacts

### Requirement: A change only in apps/api runs only the API pipeline
CI and deploy workflows SHALL run the API jobs when `apps/api`, the API contract or shared workspace files change, and MUST NOT build or deploy the web image for a change limited to `apps/api`. The API deploy MUST push a short-SHA tag (never `:latest`) and deploy only by digest to the OCIR repository `portfolio-api` (ADR 0014) and bump only the `portfolio-api` image digest in the GitOps repository.

#### Scenario: API-only pull request
- **GIVEN** a pull request that changes only files under `apps/api/`
- **WHEN** CI runs
- **THEN** API lint, typecheck, tests, build and the API image scan run
- **AND** the web image build does not run

#### Scenario: API deploy bumps only the API digest
- **GIVEN** a push to `main` that changes `apps/api/`
- **WHEN** `api-deploy.yml` runs
- **THEN** the image is pushed to OCIR as `<OCIR_REGISTRY>/<OCIR_NAMESPACE>/portfolio-api:<short-sha>` (`phx.ocir.io`) without `:latest`
- **AND** the bump commit changes only the `portfolio-api` entry of `k8s/apps/apps/portfolio-api/kustomization.yaml`

### Requirement: Images live in private OCIR and are deployed by digest
The web, API and migrator images SHALL be pushed only to private OCIR repositories `<OCIR_REGISTRY>/<OCIR_NAMESPACE>/<name>` with short-SHA tags (never `:latest`; OCIR tags are mutable) after the image scan passes, and the GitOps manifests MUST reference them by digest only, pulled with the `ocir-pull` secret.

#### Scenario: Registry switch keeps the deployed digest
- **GIVEN** the web image currently deployed from GHCR by digest
- **WHEN** it is copied to OCIR before the manifests change
- **THEN** the OCIR digest is identical to the deployed digest
- **AND** the manifests switch to the OCIR path with that same digest while the previous pod keeps serving

#### Scenario: OCIR credentials are scoped
- **GIVEN** the workflows in `.github/workflows`
- **WHEN** CI checks the secret references
- **THEN** `secrets.OCIR_*` appears only in the image push jobs and `secrets.OCI_CLI_*` only in the retention workflow
- **AND** `ephemeral.yml` references no secret

## MODIFIED Requirements

### Requirement: Every story pull request is validated in an ephemeral environment
An `ephemeral.yml` workflow SHALL run on story pull requests on a free `ubuntu-24.04-arm` runner without secrets, start the pull request's web image, a baseline web image built from the commit currently deployed in production (no registry pull, ADR 0014) and the pull request's API image (with production-like hardening: uid 1001, read-only root filesystem, all capabilities dropped) with docker compose, run the Playwright suites against them, including the `api` suite that checks the API against `docs/api/openapi.yaml`, and upload reports, traces and screenshots as artifacts.

#### Scenario: Ephemeral run produces evidence
- **GIVEN** a story pull request into a feature branch
- **WHEN** `ephemeral.yml` runs
- **THEN** both web containers and the API container report ready on `/readyz` before the tests start
- **AND** the Playwright HTML report, traces and screenshots are uploaded as artifacts
- **AND** a failing test fails the workflow

#### Scenario: Read-only API checked on the built image
- **GIVEN** the API container started from the pull request's image
- **WHEN** the Playwright `api` suite runs
- **THEN** every non-read method on every listed path returns `405` with `Allow: GET, HEAD, OPTIONS`
- **AND** every response validates against `docs/api/openapi.yaml`
