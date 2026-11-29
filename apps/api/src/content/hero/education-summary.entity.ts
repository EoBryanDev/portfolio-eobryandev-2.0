/** Hero education derived from the primary EDUCATION career entry (schema.md section 2). */
export class EducationSummary {
  constructor(
    readonly careerEntryId: string,
    readonly fieldOfStudy: string,
    readonly institution: string,
    readonly endYear: number | null,
  ) {}

  /** "{fieldOfStudy}, {institution} {endYear}"; no year when `endYear` is null. Never stored. */
  get label(): string {
    const base = `${this.fieldOfStudy}, ${this.institution}`;
    return this.endYear === null ? base : `${base} ${this.endYear}`;
  }
}
