import type { Kysely } from 'kysely';
import type { IDatabase } from './database.types';
import { DatabaseHealth } from './database-health';

function dbThatNeverAnswers(): Kysely<IDatabase> {
  const never = new Promise<never>(() => undefined);
  return {
    getExecutor: () => ({
      transformQuery: (node: unknown) => node,
      compileQuery: () => ({ sql: 'SELECT 1', parameters: [], query: {} }),
      provideConnection: () => never,
      withPlugins: () => undefined,
    }),
    selectFrom: () => never,
  } as unknown as Kysely<IDatabase>;
}

describe('DatabaseHealth', () => {
  it('answers false within ~500 ms when the database never answers (no waiting on the pool)', async () => {
    const started = Date.now();

    const ok = await new DatabaseHealth(dbThatNeverAnswers()).check();

    expect(ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(900);
  });

  it('answers false (never throws) when the query rejects', async () => {
    const db = {
      getExecutor: () => {
        throw new Error('postgres://u:pw@h/d unreachable');
      },
    } as unknown as Kysely<IDatabase>;

    await expect(new DatabaseHealth(db).check()).resolves.toBe(false);
  });
});
