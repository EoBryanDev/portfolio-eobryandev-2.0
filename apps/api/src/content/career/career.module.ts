import { Module } from '@nestjs/common';
import { CareerController } from './career.controller';
import { CAREER_ENTRY_REPOSITORY } from './career-entry.repository';
import { GetCareerUseCase } from './get-career.usecase';
import { KyselyCareerEntryRepository } from './kysely-career-entry.repository';

// No imports: the read-only database module is global (D-230-1).
@Module({
  controllers: [CareerController],
  providers: [
    GetCareerUseCase,
    { provide: CAREER_ENTRY_REPOSITORY, useClass: KyselyCareerEntryRepository },
  ],
})
export class CareerModule {}
