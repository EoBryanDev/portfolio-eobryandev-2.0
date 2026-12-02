## Decisions

- D-361-1 Remove, do not hide. Dormant code and an unused table are cost without value (owner decision).
- D-361-2 (revised 2026-12-02 after the architect review of PR #31, finding B1) No migration in this change: dropping the table in the same release breaks an API image rollback, because the previous image still runs `DELETE FROM "story-passages"` in its seed cleanup. The drop (0007, with an ACCESS EXCLUSIVE lock before the row-count guard) is a second release in a separate card.
- D-361-3 Rollout: with one image bump Argo runs the migrator before the web rolls, so there is no web-first ordering; it is safe because the section is flag-off and the table remains. API rollback is harmless (table still exists).
- D-361-4 The mockup: delete the `story-*` frames from `dynamic-portfolio` (designer, via pencil MCP; pencil must be connected), keep PersonaWords frames.
- D-361-5 Archived OpenSpec changes are history and are NOT edited (the earlier eob-218 archive edit was a defect, see EOB-358).
