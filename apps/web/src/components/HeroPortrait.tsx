'use client';

import type { IImageV1 } from '@portfolio/api-types';
import Image from 'next/image';
import type React from 'react';
import { useState } from 'react';

interface IHeroPortraitProps {
  readonly image: IImageV1 | null;
}

/** Hides itself on null/onError; the parent container keeps the layout. */
export function HeroPortrait({
  image,
}: IHeroPortraitProps): React.JSX.Element | null {
  const [failed, setFailed] = useState(false);
  if (!image || failed) return null;
  return (
    <Image
      src={image.url}
      alt={image.alt}
      width={image.width}
      height={image.height}
      sizes="(min-width: 768px) 100vw, 80vh"
      className="object-contain object-bottom h-[80svh] md:h-svh w-auto max-w-none md:max-w-full drop-shadow-2xl grayscale translate-x-4 md:translate-x-24 lg:translate-x-[20vw]"
      priority
      onError={() => setFailed(true)}
    />
  );
}
