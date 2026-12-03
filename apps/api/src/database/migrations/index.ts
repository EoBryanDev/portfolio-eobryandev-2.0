import type { Migration, MigrationProvider } from 'kysely/migration';
import { migration0001 } from './0001-init';
import { migration0002 } from './0002-career-entries';
import { migration0003 } from './0003-profiles';
import { migration0004 } from './0004-tech-stack';
import { migration0005 } from './0005-projects';
import { migration0006 } from './0006-story-passages';
import { migration0007 } from './0007-drop-story-passages';

/** Static list: no directory scan, no path config at runtime (D-221-3). Add new migrations here in order. */
export const MIGRATIONS: Readonly<Record<string, Migration>> = {
  '0001-init': migration0001,
  '0002-career-entries': migration0002,
  '0003-profiles': migration0003,
  '0004-tech-stack': migration0004,
  '0005-projects': migration0005,
  '0006-story-passages': migration0006,
  '0007-drop-story-passages': migration0007,
};

export class StaticMigrationProvider implements MigrationProvider {
  async getMigrations(): Promise<Record<string, Migration>> {
    return { ...MIGRATIONS };
  }
}
