import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { ReadinessService } from './health/readiness.service';

@Module({
  controllers: [HealthController],
  providers: [ReadinessService],
})
export class AppModule {}
