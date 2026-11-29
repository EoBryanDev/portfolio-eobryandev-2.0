import type { ICareerEntryV1Dto, ICareerV1Dto } from './career.dto';
import type { CareerEntry } from './career-entry.entity';

/** v1 mapper: explicit allowlist of the contract fields (SR-API-7). */
export function toCareerV1(entries: readonly CareerEntry[]): ICareerV1Dto {
  return {
    entries: entries.map(
      (e): ICareerEntryV1Dto => ({
        id: e.slug,
        type: e.type,
        title: e.title,
        organization: e.organization,
        location: e.location,
        period: e.periodLabel,
        startDate: e.startDate,
        endDate: e.endDate,
        description: e.description,
        highlights: [...e.highlights],
        order: e.sortOrder,
      }),
    ),
  };
}
