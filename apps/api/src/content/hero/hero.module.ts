import { Module } from '@nestjs/common';
import { GetHeroUseCase } from './get-hero.usecase';
import { HeroController } from './hero.controller';
import { HERO_REPOSITORY } from './hero.repository';
import { KyselyHeroRepository } from './kysely-hero.repository';

// No imports: the read-only database module is global (D-230-1).
@Module({
  controllers: [HeroController],
  providers: [
    GetHeroUseCase,
    { provide: HERO_REPOSITORY, useClass: KyselyHeroRepository },
  ],
})
export class HeroModule {}
