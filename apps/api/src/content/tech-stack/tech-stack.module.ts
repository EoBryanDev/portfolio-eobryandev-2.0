import { Module } from '@nestjs/common';
import { GetTechStackUseCase } from './get-tech-stack.usecase';
import { KyselyTechCategoryRepository } from './kysely-tech-category.repository';
import { TECH_CATEGORY_REPOSITORY } from './tech-category.repository';
import { TechStackController } from './tech-stack.controller';

// No imports: the read-only database module is global (D-230-1).
@Module({
  controllers: [TechStackController],
  providers: [
    GetTechStackUseCase,
    {
      provide: TECH_CATEGORY_REPOSITORY,
      useClass: KyselyTechCategoryRepository,
    },
  ],
})
export class TechStackModule {}
