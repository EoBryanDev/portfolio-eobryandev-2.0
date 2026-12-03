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
- SEC-NEW (EOB-255, Medium): the Terraform pipeline user `github-cicd-eobryandev-user` has `manage all-resources in tenancy` and its API key is in the Terraform state, so it is a second identity that can write to and re-policy bucket `eobryandev` (SR-BKT-2 as written allows only the owner). Accepted as the IaC deployer identity. Compensating controls: the key lives only in GitHub secrets and the remote state, anonymous write/list on the bucket is denied (verified 2026-12-03), versioning keeps previous object versions 30 days. Exit: move the pipeline to short-lived OCI credentials (improvement card). Accepted by the owner, 2026-12-03.
