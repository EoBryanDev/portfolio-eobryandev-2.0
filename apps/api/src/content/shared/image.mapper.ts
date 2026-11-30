import type { IImageV1Dto } from './content.dto';

/** All four image columns or null (DB CHECK all-or-none); any missing part yields null. */
export function toImageV1(
  url: string | null,
  alt: string | null,
  width: number | null,
  height: number | null,
): IImageV1Dto | null {
  if (url === null || alt === null || width === null || height === null) {
    return null;
  }
  return { url, alt, width, height };
}
