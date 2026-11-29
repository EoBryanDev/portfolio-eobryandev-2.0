import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { DatabaseHealth } from '../database/database-health';

export interface IReadiness {
  readonly ready: boolean;
  /** Present only while the process is up and the database was actually checked. */
  readonly database?: 'ok' | 'error';
}

/**
 * Readiness: false until bootstrap finished and as soon as shutdown starts (D-214-1);
 * while up it also needs the database (reachable, expected migration applied).
 */
@Injectable()
export class ReadinessService
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private ready = false;

  constructor(private readonly databaseHealth: DatabaseHealth) {}

  onApplicationBootstrap(): void {
    this.ready = true;
  }

  beforeApplicationShutdown(): void {
    this.ready = false;
  }

  isReady(): boolean {
    return this.ready;
  }

  async check(): Promise<IReadiness> {
    if (!this.ready) return { ready: false };
    const ok = await this.databaseHealth.check();
    return { ready: ok, database: ok ? 'ok' : 'error' };
  }
}
