import { Inject, Injectable } from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import { KYSELY_RO } from './database.tokens';
import type { IDatabase } from './database.types';
import { EXPECTED_MIGRATION } from './expected-migration';

export const READINESS_DB_TIMEOUT_MS = 500;

/** Readiness probe of the database: reachable and the expected migration is applied. */
@Injectable()
export class DatabaseHealth {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  /** True only when `SELECT 1` and the migration lookup succeed within 500 ms; never throws. */
  async check(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), READINESS_DB_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.query(), timeout]);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private async query(): Promise<boolean> {
    await sql`SELECT 1`.execute(this.db);
    const row = await this.db
      .selectFrom('kysely_migration')
      .select('name')
      .where('name', '=', EXPECTED_MIGRATION)
      .executeTakeFirst();
    return row !== undefined;
  }
}
