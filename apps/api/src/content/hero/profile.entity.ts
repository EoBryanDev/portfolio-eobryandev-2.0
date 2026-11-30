export interface IProfileImage {
  readonly url: string | null;
  readonly alt: string | null;
  readonly width: number | null;
  readonly height: number | null;
}

/** Singleton profile `main` (schema.md section 3). */
export class Profile {
  constructor(
    readonly slug: string,
    readonly location: string,
    readonly role: string,
    readonly image: IProfileImage,
  ) {}
}
