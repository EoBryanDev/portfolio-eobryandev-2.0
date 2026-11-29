/** API versions served today (ADR 0010); the use case maps per version. */
export type TApiVersion = '1';

/** Contract schema `Image`. */
export interface IImageV1Dto {
  readonly url: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}
