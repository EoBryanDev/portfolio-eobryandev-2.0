import { Module } from '@nestjs/common';
import { CareerModule } from './content/career/career.module';
import { HeroModule } from './content/hero/hero.module';
import { ProjectsModule } from './content/projects/projects.module';
import { TechStackModule } from './content/tech-stack/tech-stack.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { ReadinessService } from './health/readiness.service';

@Module({
  imports: [
    DatabaseModule.forReadOnly(),
    CareerModule,
    TechStackModule,
    ProjectsModule,
    HeroModule,
  ],
  controllers: [HealthController],
  providers: [ReadinessService],
})
export class AppModule {}
