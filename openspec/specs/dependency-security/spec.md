# dependency-security Specification

## Purpose
TBD - created by archiving change eob-204-security-hotfix. Update Purpose after archive.
## Requirements
### Requirement: No open high or critical advisories for next, sharp and postcss
The deployed site SHALL use `next` and `eslint-config-next` at version 16.4.1 or later, `sharp` at 0.35.5 or later and `postcss` at 8.5.18 or later, and the production dependency audit MUST report no open high or critical advisory for these packages.

#### Scenario: Audit of the deployed version is clean
- **GIVEN** the live site
- **WHEN** the dependency audit (`pnpm audit --audit-level=high --prod`) runs on the deployed version
- **THEN** no open high or critical advisory remains for `next`, `sharp` or `postcss`
- **AND** the locked versions are next >= 16.4.1, sharp >= 0.35.5 and postcss >= 8.5.18

### Requirement: The deploy workflow blocks images with high or critical advisories
The web deploy workflow (`.github/workflows/web-deploy.yml`, which replaces `docker-deploy.yml`) SHALL run an `audit` job (production audit at high level, lint and tests, with read-only permissions and no secrets) and the image build and push MUST depend on it. The built image MUST also pass a Trivy scan that fails on fixable high or critical findings before it is pushed.

#### Scenario: Audit failure blocks the image push
- **GIVEN** a push to `main` whose production dependencies have an open high or critical advisory
- **WHEN** the web deploy workflow runs
- **THEN** the `audit` job fails
- **AND** the image build and push does not run

#### Scenario: Image scan failure blocks the image push
- **GIVEN** a push to `main` whose built web image has a fixable high or critical OS or library finding
- **WHEN** the web deploy workflow scans the image with Trivy
- **THEN** the scan step fails
- **AND** the image is not pushed and the GitOps bump does not run

### Requirement: The upgrade causes no visible or behavioral change
After the upgrade the site SHALL look and behave exactly as before, including every section, animation and image, and lint, tests and build MUST pass.

#### Scenario: Visitor sees the same site
- **GIVEN** the upgrade is deployed
- **WHEN** a visitor opens the site
- **THEN** all current sections render with the same appearance and animations as before the upgrade
- **AND** no console errors appear

### Requirement: Image optimization works in the production image
The production image SHALL contain the `sharp` linux/arm64 binary (`@img/sharp-linux-arm64`), and the image optimizer MUST answer for existing images without error.

#### Scenario: Optimizer answers for an existing image
- **GIVEN** the production image built for linux/arm64
- **WHEN** `/_next/image` is requested for an existing image
- **THEN** it answers successfully without error
- **AND** the image contains `@img/sharp-linux-arm64`

### Requirement: Production verification and closure of SEC-001
After the production deploy, the production smoke test SHALL pass and Cybersec MUST record SEC-001 as closed, confirming the deployed versions.

#### Scenario: Smoke test passes and SEC-001 is closed
- **GIVEN** the deploy finished and is healthy
- **WHEN** QA runs the production smoke test
- **THEN** the smoke test passes
- **AND** Cybersec confirms the deployed versions and records SEC-001 closed

### Requirement: The hotfix deploys alone through the production gate
The upgrade SHALL reach production through the PR chain and the production gate (the owner's merge of the feature PR into `main`), before any other epic change, and a rollback MUST be possible by reverting the image tag.

#### Scenario: Hotfix is promoted alone
- **GIVEN** the hotfix PRs are approved and merged by the user and the Cybersec gate is recorded
- **WHEN** the production gate is approved and the user merges the feature PR into `main` (the pipeline then builds the image and bumps the tag in the infra repo)
- **THEN** only the hotfix image is promoted and the deploy is verified healthy
- **AND** a rollback is available as a gated git revert of the image tag

