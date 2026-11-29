# monorepo-platform Specification

## Purpose
TBD - created by archiving change eob-210-monorepo-migration. Update Purpose after archive.
## Requirements
### Requirement: Root commands build, lint and test the whole workspace
The repository SHALL be a pnpm + Turborepo workspace with the web app in `apps/web` and one lockfile at the root, and `pnpm lint`, `pnpm test`, `pnpm typecheck` and `pnpm build` run from the repo root MUST succeed for every workspace package.

#### Scenario: Root lint, tests and build succeed
- **GIVEN** a clean checkout of the migrated repository and `pnpm install --frozen-lockfile`
- **WHEN** `pnpm lint`, `pnpm test` and `pnpm build` are run from the repo root
- **THEN** each command exits with status 0
- **AND** turbo runs the task for `apps/web` and the existing component tests are executed

### Requirement: Dependency installation is hardened
The workspace SHALL install with `--frozen-lockfile`, MUST allow install scripts only for packages listed in `onlyBuiltDependencies`, MUST enforce `minimumReleaseAge` of at least 1440 minutes, and MUST NOT declare `latest` or unbounded ranges; Dependabot SHALL watch npm, the Dockerfile base images and GitHub Actions.

#### Scenario: Lockfile drift fails CI
- **GIVEN** a pull request whose `package.json` changes without a matching `pnpm-lock.yaml`
- **WHEN** CI installs dependencies
- **THEN** the install step fails

#### Scenario: Unlisted install script is not executed
- **GIVEN** a dependency with a `postinstall` script that is not in `onlyBuiltDependencies`
- **WHEN** `pnpm install` runs
- **THEN** the script is not executed

### Requirement: Pull request CI runs affected tasks and security scans without secrets
A `ci.yml` workflow SHALL run on `pull_request` (never `pull_request_target`) with top-level `permissions: contents: read`, no secrets, and actions pinned by commit SHA; it MUST run lint, typecheck, tests and build for the packages affected by the change, the dependency scan (fail on high/critical production advisories, fail on critical dev advisories), SAST with CodeQL, secret scanning with gitleaks, and the IaC scan of the Dockerfile, and any failure MUST block the merge.

#### Scenario: A finding blocks the pull request
- **GIVEN** a pull request that introduces a committed secret, a high SAST finding or a high production advisory
- **WHEN** `ci.yml` runs
- **THEN** the corresponding job fails
- **AND** the pull request shows a failed required check

#### Scenario: Only affected packages are built
- **GIVEN** a pull request that changes only files under `apps/web`
- **WHEN** `ci.yml` runs
- **THEN** turbo runs lint, typecheck, test and build only for `apps/web` and the packages that depend on it

### Requirement: A change only in apps/web runs only the web pipeline
The web deploy workflow SHALL trigger on push to `main` only for changes under `apps/web/**`, `packages/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, root `package.json` or its own workflow files, and no other deploy workflow MUST build or deploy for a change confined to `apps/web`.

#### Scenario: Web-only change deploys only the web
- **GIVEN** a merge to `main` that changes only files under `apps/web`
- **WHEN** GitHub evaluates the workflows
- **THEN** only `web-deploy.yml` builds and deploys
- **AND** no other image is built or bumped

#### Scenario: Documentation-only change deploys nothing
- **GIVEN** a merge to `main` that changes only files under `docs/` or `openspec/`
- **WHEN** GitHub evaluates the workflows
- **THEN** `web-deploy.yml` does not run

### Requirement: The web image is hardened and scanned
The web image SHALL be built from the repo root with `turbo prune web --docker` for `linux/arm64`, with a Node 24 builder and a distroless `nodejs24` runner both pinned by digest, MUST run as non-root uid 1001, MUST NOT contain a shell, npm, corepack or yarn in the runner stage, MUST contain the `@img/sharp-linux-arm64` binary, MUST be scanned by Trivy (fail on fixable high/critical) with a CycloneDX SBOM attached, and MUST be pushed only with its short git SHA tag (no `:latest`).

#### Scenario: Runner stage has no package managers
- **GIVEN** the web image built by CI
- **WHEN** its filesystem is inspected
- **THEN** no `npm`, `npx`, `corepack`, `yarn` or `yarnpkg` binary or module directory and no `/bin/sh` exists
- **AND** the image user is uid 1001 and the Node major version is 24

#### Scenario: Image scan gates the build
- **GIVEN** the web image built by CI
- **WHEN** Trivy scans it with severity HIGH,CRITICAL and unfixed findings ignored
- **THEN** the job fails if any finding remains
- **AND** the SBOM and the scan report are uploaded as workflow artifacts

#### Scenario: sharp binary is present for arm64
- **GIVEN** the web image built for `linux/arm64`
- **WHEN** its filesystem is inspected
- **THEN** `@img/sharp-linux-arm64` is present in the standalone `node_modules`

### Requirement: Every story pull request is validated in an ephemeral environment
An `ephemeral.yml` workflow SHALL run on story pull requests on a free `ubuntu-24.04-arm` runner without secrets, start the pull request's web image and the current production web image with docker compose, run the Playwright suites against them, and upload reports, traces and screenshots as artifacts.

#### Scenario: Ephemeral run produces evidence
- **GIVEN** a story pull request into a feature branch
- **WHEN** `ephemeral.yml` runs
- **THEN** both web containers report ready on `/readyz` before the tests start
- **AND** the Playwright HTML report, traces and screenshots are uploaded as artifacts
- **AND** a failing test fails the workflow

