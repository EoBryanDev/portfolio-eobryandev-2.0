import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';

/** Readiness: true once bootstrap finished, false as soon as shutdown starts (D-214-1). */
@Injectable()
export class ReadinessService
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private ready = false;

  onApplicationBootstrap(): void {
    this.ready = true;
  }

  beforeApplicationShutdown(): void {
    this.ready = false;
  }

  isReady(): boolean {
    return this.ready;
  }
}
