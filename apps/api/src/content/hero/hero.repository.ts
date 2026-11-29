import type { HeroSnapshot } from './hero-snapshot.entity';

export const HERO_REPOSITORY = Symbol('HERO_REPOSITORY');
export const HERO_PROFILE_SLUG = 'main';

export interface IHeroRepository {
  /** One coarse call: profile and primary education from one REPEATABLE READ snapshot (10A rule 1). */
  getHeroSnapshot(): Promise<HeroSnapshot>;
}
