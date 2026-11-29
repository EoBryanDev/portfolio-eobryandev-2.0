import type { IImageV1Dto } from '../shared/content.dto';

/** Contract schema `Project`. */
export interface IProjectV1Dto {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly githubUrl: string | null;
  readonly liveUrl: string | null;
  readonly isFeatured: boolean;
  readonly image: IImageV1Dto | null;
  readonly order: number;
}

/** Contract schema `Projects`. */
export interface IProjectsV1Dto {
  readonly projects: readonly IProjectV1Dto[];
}
