## 1. Upgrade

- [x] EOB-238 Upgrade next and eslint-config-next to 16.4.6 (exact), sharp to 0.35.6, postcss to 8.5.23 on the current single-app repo, and add the `audit` job (audit --prod --audit-level=high, lint, tests; read-only, no secrets; build-push needs it) to docker-deploy.yml (frontend)

## 2. Verification

- [x] EOB-240 Verify the upgrade: audit, lint/tests/build, visual parity and sharp arm64 binary (qa). Report: docs/qa/eob-204-validation.md. The arm64 binary check and the `needs: audit` push gate are NOT VERIFIED here and are covered by EOB-261 after promotion; mobile pixel parity is NOT VERIFIED (the baseline control is also unstable) and accepted on human review.

## 3. Release (tracked in Linear, executed after the story and feature PRs are merged; not part of this change's checklist)

- EOB-260 Hotfix PR, production deploy gate and production deploy (devops). The project pipeline deploys when the feature PR is merged into `main`.
- EOB-261 Production smoke test (incl. sharp arm64 and `/_next/image`) and Cybersec closure of SEC-001 (qa)
