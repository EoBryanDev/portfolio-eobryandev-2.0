# tests/e2e

## Production smoke (EOB-237)

`specs/production-smoke.spec.ts` is GET only, needs no secrets and mutates nothing. Run by the release tasks after each production step:

    PROD_URL=https://eobryandev.synit.top npx playwright test --project=production specs/production-smoke.spec.ts

Set `EXPECT_HEALTH=1` once cutover step 2 is live in production to also assert `/healthz`, `/readyz`, the SR-HDR-2 headers and the report-only CSP (without it they are skipped). Response times are logged as `[timing]` lines. N-6 accepts 400 or 404 (never 5xx).
