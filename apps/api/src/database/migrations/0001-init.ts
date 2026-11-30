import { type Kysely, sql } from 'kysely';
import type { Migration } from 'kysely/migration';

const RO_ROLE = 'eobryandev_portifolio_ro';
const OWNER_ROLE = 'eobryandev_portifolio_app';

/**
 * Roles/grants foundation (schema.md section 8, SR-DB-2/4, D-221-5). The roles are
 * created by the infra provisioning step; if one is missing this FAILS instead of
 * skipping, because a silent skip would leave an API that cannot read.
 */
export const migration0001: Migration = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'eobryandev_portifolio_ro') THEN
          RAISE EXCEPTION 'ro role eobryandev_portifolio_ro missing';
        END IF;
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'eobryandev_portifolio_app') THEN
          RAISE EXCEPTION 'owner role eobryandev_portifolio_app missing';
        END IF;
        EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
        EXECUTE format('GRANT CONNECT ON DATABASE %I TO eobryandev_portifolio_ro, eobryandev_portifolio_app', current_database());
      END
      $$`.execute(db);
    await sql`REVOKE CREATE ON SCHEMA public FROM PUBLIC`.execute(db);
    await sql`GRANT USAGE ON SCHEMA public TO ${sql.id(RO_ROLE)}`.execute(db);
    // Covers kysely_migration and kysely_migration_lock (created by the migrator before this runs).
    await sql`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${sql.id(RO_ROLE)}`.execute(
      db,
    );
    await sql`ALTER DEFAULT PRIVILEGES FOR ROLE ${sql.id(OWNER_ROLE)} IN SCHEMA public GRANT SELECT ON TABLES TO ${sql.id(RO_ROLE)}`.execute(
      db,
    );
  },

  async down(db: Kysely<unknown>): Promise<void> {
    await sql`SET LOCAL lock_timeout = '5s'`.execute(db);
    await sql`ALTER DEFAULT PRIVILEGES FOR ROLE ${sql.id(OWNER_ROLE)} IN SCHEMA public REVOKE SELECT ON TABLES FROM ${sql.id(RO_ROLE)}`.execute(
      db,
    );
    await sql`REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM ${sql.id(RO_ROLE)}`.execute(
      db,
    );
    await sql`REVOKE USAGE ON SCHEMA public FROM ${sql.id(RO_ROLE)}`.execute(
      db,
    );
    // Back to the PostgreSQL default for a new database (CONNECT, TEMPORARY to PUBLIC).
    await sql`
      DO $$
      BEGIN
        EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM eobryandev_portifolio_ro, eobryandev_portifolio_app', current_database());
        EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO PUBLIC', current_database());
      END
      $$`.execute(db);
  },
};
