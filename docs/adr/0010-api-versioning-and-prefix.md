# 0010 - API versioning by request header (X-API-Version)

- Status: accepted (user decision 2026-11-28: header versioning, Spring Framework 7 style; no URL prefix)
- Date: 2026-11-28

## Context
The API is read-only, cluster-internal (ADR 0008) and has one consumer (web SSR). A future admin or external consumers may need parallel versions. Health endpoints must stay at stable root paths for probes. The user wants versioning in a request header, as in Spring Framework 7 (`ApiVersionConfigurer.useRequestHeader("X-API-Version")` with a default version and a list of supported versions).

## Decision
- **Paths have no prefix and no version:** `/hero`, `/tech-stack`, `/career`, `/projects` (`/story-passages` removed 2026-12-02, EOB-361); `/healthz`, `/readyz` at the root too. Base URL `http://portfolio-api.apps.svc.cluster.local`.
- **Header `X-API-Version`** selects the behavior (response shape and rules) of a content endpoint:
  - Format: a major version with an optional minor, `^[0-9]{1,3}(\.[0-9]{1,3})?$`. `1` and `1.0` are equal.
  - Absent header: the default version `1` is used (Spring `setDefaultVersion("1")`).
  - Supported versions: `{1}`.
  - Malformed or unsupported value: **400 Bad Request**, problem type `https://eobryandev.synit.top/problems/unsupported-api-version`, with extension member `supportedVersions: ["1"]`. 400 is chosen over 406 because the version is a request header, not content negotiation (`Accept`), and it matches Spring 7's default mapping of `InvalidApiVersionException` to 400.
  - Responses echo the resolved version in `X-API-Version` and send `Vary: X-API-Version` (required because content responses are `Cache-Control: public`).
  - Deprecation, when a version is retired: `Deprecation` (RFC 9745) and `Sunset` (RFC 8594) headers on the old version for at least one release before removal.
- **Health endpoints are version-neutral:** they ignore the header (probes never send it) and never return 400.
- **Processing order** in the API: method check (405, SR-API-1) -> version check (400) -> routing (404) -> handler.
- **Nest implementation:** `app.enableVersioning({ type: VersioningType.HEADER, header: 'X-API-Version', defaultVersion: '1' })`, controllers `@Version('1')`, health `VERSION_NEUTRAL`. Nest answers an unmatched version with 404, so a version-validation middleware registered before routing produces the 400 problem response. A version-to-behavior map lives in the use-case layer (e.g. `get-hero.usecase.ts` selects the v1 mapper).
- **The web always sends `X-API-Version: 1` explicitly** (it does not rely on the default), so a future default change cannot silently change its contract.
- **Compatibility rule:** additive fields stay in the same version; removals, renames or semantic changes need a new major version, which is a DECISION.

## Alternatives considered
- URI path (`/api/v1/...`): the original proposal; rejected by the user in favor of header versioning.
- Media-type versioning (`Accept: application/vnd.eobryandev.v1+json`): more ceremony, 406 semantics, poorer tooling for a JSON-only internal API.
- Query parameter (`?version=1`): pollutes cache keys and URLs.

## Consequences
- The OpenAPI contract declares `X-API-Version` as a reusable optional header parameter (default `1`) and the 400 response on every content operation.
- Caches must key on the header (`Vary`); the Next data cache keys include the explicit header the web sends.
- If the API is ever exposed (ADR 0008 preconditions), routing a path prefix such as `/api` uses Traefik `StripPrefix`; the API paths do not change.
