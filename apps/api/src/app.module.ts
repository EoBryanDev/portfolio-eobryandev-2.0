import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { ReadinessService } from './health/readiness.service';

@Module({
  imports: [DatabaseModule.forReadOnly()],
  controllers: [HealthController],
  providers: [ReadinessService],
})
export class AppModule {}
