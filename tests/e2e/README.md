# tests/e2e

## Production smoke (EOB-237)

`specs/production-smoke.spec.ts` is GET only, needs no secrets and mutates nothing. Run by the release tasks after each production step:

    PROD_URL=https://eobryandev.synit.top npx playwright test --project=production specs/production-smoke.spec.ts

Set `EXPECT_NEW_IMAGE=1` (alias `EXPECT_HEALTH=1`) to also assert `/healthz`, `/readyz`, the SR-HDR-2 headers, the report-only CSP and no `X-Powered-By`. These come with the new image, which ships in cutover step 1 (D-210-1 = A); step 2 only adds the hardened manifests. Run with the flag after step 1 (EOB-306) and again after step 2 (EOB-307); run without it only pre-cutover, against the current production image (the checks are skipped, not failed). Response times are logged as `[timing]` lines. N-6 accepts 400 or 404 (never 5xx).
