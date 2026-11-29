import { Controller, Get, Res, VERSION_NEUTRAL } from '@nestjs/common';
import type { Response } from 'express';
import { ReadinessService } from './readiness.service';

@Controller({ version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get('healthz')
  healthz(@Res({ passthrough: true }) res: Response): { status: 'ok' } {
    res.setHeader('Cache-Control', 'no-store');
    return { status: 'ok' };
  }

  @Get('readyz')
  async readyz(@Res({ passthrough: true }) res: Response): Promise<{
    status: 'ok' | 'error';
    checks?: { database: 'ok' | 'error' };
  }> {
    res.setHeader('Cache-Control', 'no-store');
    const { ready, database } = await this.readiness.check();
    if (!ready) res.status(503);
    const status = ready ? 'ok' : 'error';
    return database ? { status, checks: { database } } : { status };
  }
}
