import {
  Controller,
  Get,
  Inject,
  Module,
  Req,
  Res,
  Version,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type Kysely, sql } from 'kysely';
import { sendContent } from '../content/shared/content-response';
import { KYSELY_RO } from '../database/database.tokens';
import type { IDatabase } from '../database/database.types';
import { startContentApp } from './content-app';
import { ADMIN_URL } from './postgres';

@Controller()
class ProbeController {
  constructor(@Inject(KYSELY_RO) private readonly db: Kysely<IDatabase>) {}

  @Version('1')
  @Get('probe/count')
  async count(@Req() req: Request, @Res() res: Response): Promise<void> {
    const { rows } = await sql<{ n: number; ro: string }>`
      SELECT (SELECT count(*)::int FROM "career-entries") AS n,
             current_setting('default_transaction_read_only') AS ro`.execute(
      this.db,
    );
    sendContent(req, res, rows[0]);
  }

  @Version('1')
  @Get('probe/write')
  async write(): Promise<void> {
    await sql`DELETE FROM "career-entries"`.execute(this.db);
  }
}

// No imports: the read-only database module is global (D-230-1).
@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe.skipIf(!ADMIN_URL)(
  'startContentApp (read-only role, Postgres 17)',
  () => {
    it('serves the seeded production data through the global read-only database', async () => {
      const ctx = await startContentApp({
        modules: [ProbeModule],
        seed: 'production',
      });
      try {
        const res = await fetch(`${ctx.base}/probe/count`);

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ n: 3, ro: 'on' });
        expect(res.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
      } finally {
        await ctx.close();
      }
    });

    it('runs as the read-only role: writes fail and surface as a generic 500', async () => {
      const ctx = await startContentApp({
        modules: [ProbeModule],
        seed: 'production',
      });
      try {
        const res = await fetch(`${ctx.base}/probe/write`);

        expect(res.status).toBe(500);
        const rows = await sql<{
          n: number;
        }>`SELECT count(*)::int AS n FROM "career-entries"`.execute(
          ctx.owner as Kysely<IDatabase>,
        );
        expect(rows.rows[0]?.n).toBe(3);
      } finally {
        await ctx.close();
      }
    });

    it('answers 503 quickly when the database is unreachable', async () => {
      const ctx = await startContentApp({
        modules: [ProbeModule],
        unreachable: true,
      });
      try {
        const started = Date.now();
        const res = await fetch(`${ctx.base}/probe/count`);

        expect(res.status).toBe(503);
        expect(res.headers.get('retry-after')).toBe('5');
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(Date.now() - started).toBeLessThan(1500);
      } finally {
        await ctx.close();
      }
    });
  },
);
