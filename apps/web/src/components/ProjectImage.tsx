'use client';

import type { IImageV1 } from '@portfolio/api-types';
import { ImageOff } from 'lucide-react';
import Image from 'next/image';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

interface IProjectImageProps {
  readonly image: IImageV1 | null;
  readonly title: string;
}

/** 16:9 media box. Same box for image and fallback so nothing shifts. */
export function ProjectImage({
  image,
  title,
}: IProjectImageProps): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // A cached image can finish before hydration, so onLoad never fires.
  useEffect(() => {
    const el = imgRef.current;
    if (el?.complete && el.naturalWidth > 0) setLoaded(true);
  }, []);

  const showImage = image !== null && !failed;

  return (
    <div className="w-full aspect-video bg-linear-to-br from-white/5 to-transparent border-b border-white/5 flex items-center justify-center relative overflow-hidden group-hover:from-white/10 transition-colors duration-300">
      {showImage ? (
        <Image
          ref={imgRef}
          src={image.url}
          alt={image.alt || title}
          fill
          className={`object-cover transition-[opacity,transform] duration-300 motion-reduce:transition-none ${
            loaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.02]'
          } motion-reduce:scale-100`}
          sizes="(max-width: 768px) 100vw, 50vw"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex flex-col items-center gap-2">
          <ImageOff aria-hidden="true" className="h-6 w-6 text-white/40" />
          <span className="text-neutral-400 font-medium text-sm tracking-widest uppercase">
            Sem imagem
          </span>
        </div>
      )}
    </div>
  );
}
