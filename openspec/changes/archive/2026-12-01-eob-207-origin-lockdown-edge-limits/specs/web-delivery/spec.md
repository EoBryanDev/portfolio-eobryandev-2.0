## ADDED Requirements
### Requirement: Origin accepts web traffic only from Cloudflare
The OCI security list SHALL allow TCP 80 and 443 only from the Cloudflare IPv4 ranges and MUST keep the SSH (22) rule, the `10.0.0.0/16` rule and the LB health checks working.

#### Scenario: Direct origin access is refused
- **GIVEN** the lockdown applied
- **WHEN** a client outside Cloudflare connects to the LB IP or a node public IP on 80 or 443
- **THEN** the connection is refused or times out

#### Scenario: All hostnames still answer through Cloudflare
- **GIVEN** the lockdown applied
- **WHEN** the portfolio, palpitai, argo and grafana hostnames are requested via Cloudflare
- **THEN** each returns 200 (or its normal auth redirect)
- **AND** the OCI LB backend set reports healthy and SSH on port 22 still works

### Requirement: Image optimizer is rate limited at the edge
Cloudflare SHALL rate limit `/_next/image` with a Terraform-managed rule that fits the free-plan quota.

#### Scenario: Burst on the optimizer is limited
- **GIVEN** the rate-limit rule is active
- **WHEN** one IP exceeds the configured request rate on `/_next/image`
- **THEN** Cloudflare answers 429 for the mitigation period
- **AND** normal page requests are not limited

### Requirement: Strict TLS and HSTS at the edge
The Cloudflare zone SHALL use SSL mode Full (strict), send HSTS and enforce a minimum TLS version of 1.2.

#### Scenario: TLS settings verified
- **GIVEN** the zone settings applied
- **WHEN** the site is requested over HTTPS
- **THEN** the response carries `Strict-Transport-Security`
- **AND** TLS 1.1 is refused (no observed evidence yet, min TLS 1.2 is set as code)
