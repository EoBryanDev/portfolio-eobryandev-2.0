import type { IImageV1Dto } from '../shared/content.dto';

/** Contract schema `EducationSummary`. */
export interface IEducationSummaryV1Dto {
  readonly careerEntryId: string;
  readonly fieldOfStudy: string;
  readonly institution: string;
  readonly endYear: number | null;
  readonly label: string;
}

/** Contract schema `Hero`. */
export interface IHeroV1Dto {
  readonly location: string;
  readonly role: string;
  readonly education: IEducationSummaryV1Dto | null;
  readonly portrait: IImageV1Dto | null;
}
