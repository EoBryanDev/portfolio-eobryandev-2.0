import { randomBytes } from 'node:crypto';
import { Client } from 'pg';

export const RO_ROLE = 'eobryandev_portifolio_ro';
export const OWNER_ROLE = 'eobryandev_portifolio_app';
const ROLE_PASSWORD = 'itest';

/** Superuser URL of the CI Postgres service (or a local container). Integration specs skip without it. */
export const ADMIN_URL: string | undefined =
  process.env.INTEGRATION_ADMIN_URL ?? process.env.DATABASE_URL;

export interface ITestDatabase {
  readonly name: string;
  readonly ownerUrl: string;
  readonly roUrl: string;
  readonly adminUrl: string;
  drop(): Promise<void>;
}

function withDatabase(url: string, database: string, user?: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  if (user) {
    parsed.username = user;
    parsed.password = ROLE_PASSWORD;
  }
  return parsed.toString();
}

/**
 * Reproduces provision-portfolio + provision-portfolio-ro: both roles (cluster-global,
 * idempotent) with the SR-DB-3 settings, and a fresh database owned by the owner role.
 */
export async function createTestDatabase(
  adminUrl: string,
): Promise<ITestDatabase> {
  const name = `eob_${randomBytes(6).toString('hex')}`;
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    for (const [role, limit] of [
      [OWNER_ROLE, 20],
      [RO_ROLE, 10],
    ] as const) {
      await admin.query(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') THEN
            CREATE ROLE ${role} LOGIN NOINHERIT PASSWORD '${ROLE_PASSWORD}' CONNECTION LIMIT ${limit};
          END IF;
        END $$`);
    }
    await admin.query(`CREATE DATABASE "${name}" OWNER ${OWNER_ROLE}`);
    await admin.query(
      `ALTER ROLE ${RO_ROLE} IN DATABASE "${name}" SET default_transaction_read_only = on`,
    );
    await admin.query(
      `ALTER ROLE ${RO_ROLE} IN DATABASE "${name}" SET statement_timeout = '5s'`,
    );
  } finally {
    await admin.end();
  }
  return {
    name,
    ownerUrl: withDatabase(adminUrl, name, OWNER_ROLE),
    roUrl: withDatabase(adminUrl, name, RO_ROLE),
    adminUrl: withDatabase(adminUrl, name),
    async drop(): Promise<void> {
      const client = new Client({ connectionString: adminUrl });
      await client.connect();
      try {
        await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      } finally {
        await client.end();
      }
    },
  };
}
