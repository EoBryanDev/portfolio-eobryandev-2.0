# Security exceptions (SR-CI-8)

An exception is a recorded, time-boxed acceptance of a finding that the CI gate would otherwise fail. It needs
an owner acceptance and an expiry. Without renewal at expiry the gate is FAIL.

## EXC-001 (SEC-014 residual): OpenSSL QUIC DoS in libssl3t64, runner base image

- Advisories: CVE-2026-107494 (HIGH), CVE-2026-124709 (HIGH). Debian status `fix_deferred` (no fixed package in debian 13).
- Package: libssl3t64 3.5.9-1~deb13u1 in `gcr.io/distroless/nodejs24-debian13@sha256:235cae47d37e0ba4ab70a723ed0bfd4f619c04d16d4226371d5d0c71a52f9211` (`apps/web/Dockerfile`, `RUNNER_IMAGE`).
- Reachability: not reachable. Both bugs are in the OpenSSL QUIC stack only. The app is a Next.js HTTP/1.1 server behind ingress and Cloudflare, opens no QUIC listener or client, and the Node binary uses its bundled OpenSSL. Impact if reached: denial of service (memory), no confidentiality or integrity impact.
- Compensating controls: non-root uid 1001, distroless (no shell or package manager), resource limits, Trivy gate in CI (fails on any fixable HIGH or CRITICAL).
- Exit criteria: rebuild on a distroless digest whose libssl3t64 is fixed; Dependabot and Trivy re-scan.
- Accepted by: the owner, 2026-11-29. Expiry: 2026-12-29 (30 days). Re-review at expiry.

## Accepted risks (not CI exceptions)

- SEC-007: `INFRA_PAT` is a repository-level secret and the `production-gitops` environment is auto-created without protection. The PAT is fine-grained and limited to `oci-infra` (owner statement, 2026-11-29). Accepted by the owner, 2026-11-29. The bump job fails closed when the secret is missing.
- RISK-EOB-255 (Medium, tenancy-wide): the Terraform pipeline identity has tenancy-wide manage rights, so besides the owner it can also write to and re-policy bucket `eobryandev` (SR-BKT-2 as written allows only the owner). Its long-lived API private key is a Terraform output, so it is stored in the Terraform state. Who can read it: the GitHub repository secrets of the infra repo (owner only) and anyone holding the state backend URL (a pre-authenticated request to the private state bucket, itself kept only in those secrets). Compensating controls: single-owner repo and tenancy, anonymous list/write on `eobryandev` denied (verified 2026-12-03), versioning keeps previous object versions 30 days, OCI Audit. Exit: EOB-372 (short-lived OCI credentials, scoped identity, no private key in state). Accepted by the owner, 2026-12-03. Expiry: 2027-03-03. Re-review at expiry.
- RISK-EOB-374 (Medium, infra host): the `tls` and `pgbackup` Ansible roles of oci-infra pass the Cloudflare origin private key and the S3 backup keys through Ansible `environment:`, so each full `site.yml` run puts them on the sudo command line of the master (auth.log/journal, `/proc` cmdline while the task runs). Also, the master role reads the cluster join token without `no_log`, so it shows in controller output under `-v`. Who can read them: root/adm on the master (only the owner's SSH key, held as an infra repository secret, see EOB-370) and the private Actions logs at high verbosity. Compensating controls: single-owner host with SSH key only, no other local users, the full playbook runs rarely (only through the owner-approved workflow), Cloudflare origin certificate only valid behind Cloudflare. Exit: EOB-374 (files with root 0600 instead of `environment:`, `no_log` on the token tasks, then rotate the origin key and the S3 keys and purge the old log entries). Accepted by the owner, 2026-12-03 (deferred to post-delivery). Expiry: 2027-03-03. Re-review at expiry.
