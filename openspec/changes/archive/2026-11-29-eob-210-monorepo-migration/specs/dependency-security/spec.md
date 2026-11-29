## MODIFIED Requirements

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
