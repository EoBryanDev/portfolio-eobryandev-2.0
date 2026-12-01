## ADDED Requirements
### Requirement: Monthly infrastructure drift plan
The infra repository SHALL run a scheduled monthly `terraform plan` that detects Cloudflare IP range drift and MUST NOT apply.

#### Scenario: Range change is reported
- **GIVEN** Cloudflare publishes a changed IP range
- **WHEN** the monthly workflow runs
- **THEN** the plan exits with code 2 and the run reports the drift
- **AND** no apply is performed

### Requirement: Infra apply is gated and evidenced
The origin lockdown apply SHALL require the recorded `infra` approval and a quiet window, and Cybersec gate evidence MUST be recorded.

#### Scenario: Apply without approval is blocked
- **GIVEN** no valid `infra` approval
- **WHEN** an apply is attempted
- **THEN** the hook blocks it
