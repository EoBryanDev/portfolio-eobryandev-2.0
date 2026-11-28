## 1. Upgrade

- [x] EOB-238 Upgrade next and eslint-config-next to 16.4.6 (exact), sharp to 0.35.6, postcss to 8.5.23 on the current single-app repo, and add the `audit` job (audit --prod --audit-level=high, lint, tests; read-only, no secrets; build-push needs it) to docker-deploy.yml (frontend)

## 2. Verification

- [ ] EOB-240 Verify the upgrade: audit, lint/tests/build, visual parity and sharp arm64 binary (qa)

## 3. Release

- [ ] EOB-260 Hotfix PR, production deploy gate and gitops-promote prod (devops)
- [ ] EOB-261 Production smoke test and Cybersec closure of SEC-001 (qa)
