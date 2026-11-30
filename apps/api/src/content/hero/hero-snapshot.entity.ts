import type { EducationSummary } from './education-summary.entity';
import type { Profile } from './profile.entity';

/** Profile and primary education read in one snapshot; `profile` is null when `main` is missing. */
export class HeroSnapshot {
  constructor(
    readonly profile: Profile | null,
    readonly education: EducationSummary | null,
  ) {}
}
