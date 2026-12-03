/**
 * Name of the newest migration this image needs. /readyz is 503 until it is in
 * `kysely_migration` (D-221-1). Any story that adds a migration bumps it; the unit
 * test fails otherwise.
 */
export const EXPECTED_MIGRATION = '0007-drop-story-passages';
