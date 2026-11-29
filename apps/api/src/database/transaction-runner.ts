import { Inject, Injectable } from '@nestjs/common';
import { type Kysely, sql, type Transaction } from 'kysely';
import { KYSELY_RO } from './database.tokens';
import type { IDatabase } from './database.types';

/** Schema.md section 10A: reads that build one response share one snapshot. */
export interface ITransactionRunner {
  /** REPEATABLE READ, READ ONLY; `fn` must only run database calls (rule 3). */
  readSnapshot<T>(fn: (trx: Transaction<IDatabase>) => Promise<T>): Promise<T>;
}

const SERIALIZATION_FAILURE = '40001';

@Injectable()
export class KyselyTransactionRunner implements ITransactionRunner {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  async readSnapshot<T>(
    fn: (trx: Transaction<IDatabase>) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.run(fn);
    } catch (error) {
      if ((error as { code?: unknown }).code !== SERIALIZATION_FAILURE) {
        throw error;
      }
      return this.run(fn); // retried once, never more (section 10A)
    }
  }

  private run<T>(fn: (trx: Transaction<IDatabase>) => Promise<T>): Promise<T> {
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        await sql`SET LOCAL statement_timeout = '5s'`.execute(trx);
        await sql`SET LOCAL idle_in_transaction_session_timeout = '10s'`.execute(
          trx,
        );
        return fn(trx);
      });
  }
}
