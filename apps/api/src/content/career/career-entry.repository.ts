import type { CareerEntry } from './career-entry.entity';

export const CAREER_ENTRY_REPOSITORY = Symbol('CAREER_ENTRY_REPOSITORY');

export interface ICareerEntryRepository {
  /** All entries ordered by `sort_order` ascending. */
  findAll(): Promise<CareerEntry[]>;
}
