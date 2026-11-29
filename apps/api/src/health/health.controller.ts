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
  readyz(@Res({ passthrough: true }) res: Response): {
    status: 'ok' | 'error';
    checks?: Record<string, never>;
  } {
    res.setHeader('Cache-Control', 'no-store');
    if (!this.readiness.isReady()) {
      res.status(503);
      return { status: 'error' };
    }
    return { status: 'ok', checks: {} };
  }
}
