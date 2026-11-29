/** Contract schema `CareerEntry`. */
export interface ICareerEntryV1Dto {
  readonly id: string;
  readonly type: 'WORK' | 'EDUCATION';
  readonly title: string;
  readonly organization: string;
  readonly location: string;
  readonly period: string;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly description: string;
  readonly highlights: readonly string[];
  readonly order: number;
}

/** Contract schema `Career`. */
export interface ICareerV1Dto {
  readonly entries: readonly ICareerEntryV1Dto[];
}
