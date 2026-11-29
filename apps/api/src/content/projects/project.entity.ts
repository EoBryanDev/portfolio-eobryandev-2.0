export interface IProjectImage {
  readonly url: string | null;
  readonly alt: string | null;
  readonly width: number | null;
  readonly height: number | null;
}

export class Project {
  constructor(
    readonly slug: string,
    readonly title: string,
    readonly description: string,
    readonly tags: readonly string[],
    readonly githubUrl: string | null,
    readonly liveUrl: string | null,
    readonly isFeatured: boolean,
    readonly image: IProjectImage,
    readonly sortOrder: number,
  ) {}
}
