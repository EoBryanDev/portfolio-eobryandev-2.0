export type TCareerEntryType = 'WORK' | 'EDUCATION';

/** Timeline entry. Dates are `YYYY-MM` strings produced by the database (no JS Date, no time zone). */
export class CareerEntry {
  constructor(
    readonly slug: string,
    readonly type: TCareerEntryType,
    readonly title: string,
    readonly organization: string,
    readonly location: string,
    readonly periodLabel: string,
    readonly startDate: string,
    readonly endDate: string | null,
    readonly description: string,
    readonly highlights: readonly string[],
    readonly sortOrder: number,
  ) {}
}
