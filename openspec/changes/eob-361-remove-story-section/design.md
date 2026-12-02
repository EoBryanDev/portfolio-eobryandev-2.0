## Decisions

- D-361-1 Remove, do not hide. Dormant code and an unused table are cost without value (owner decision).
- D-361-2 Migration 0007 drops `"story-passages"` with `lock_timeout 5s`; `down` recreates the table and constraints identically to 0006 (copy of the DDL). Guard: the migration aborts if the table has rows (`SELECT count(*)`), so no data is ever lost silently.
- D-361-3 Rollout order: web image first (no more calls), then API image with the migration. Rolling back the API image restores the endpoint but not the table; since nothing calls it, the rollback is harmless. The expected-migration test (`expected-migration.ts`) moves to 0007.
- D-361-4 The mockup: delete the `story-*` frames from `dynamic-portfolio` (designer, via pencil MCP; pencil must be connected), keep PersonaWords frames.
- D-361-5 Archived OpenSpec changes are history and are NOT edited (the earlier eob-218 archive edit was a defect, see EOB-358).
