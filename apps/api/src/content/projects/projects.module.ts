import { Module } from '@nestjs/common';
import { GetProjectsUseCase } from './get-projects.usecase';
import { KyselyProjectRepository } from './kysely-project.repository';
import { PROJECT_REPOSITORY } from './project.repository';
import { ProjectsController } from './projects.controller';

// No imports: the read-only database module is global (D-230-1).
@Module({
  controllers: [ProjectsController],
  providers: [
    GetProjectsUseCase,
    { provide: PROJECT_REPOSITORY, useClass: KyselyProjectRepository },
  ],
})
export class ProjectsModule {}
