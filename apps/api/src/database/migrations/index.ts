import type { Migration, MigrationProvider } from 'kysely/migration';
import { migration0001 } from './0001-init';

/** Static list: no directory scan, no path config at runtime (D-221-3). Add new migrations here in order. */
export const MIGRATIONS: Readonly<Record<string, Migration>> = {
  '0001-init': migration0001,
};

export class StaticMigrationProvider implements MigrationProvider {
  async getMigrations(): Promise<Record<string, Migration>> {
    return { ...MIGRATIONS };
  }
}
