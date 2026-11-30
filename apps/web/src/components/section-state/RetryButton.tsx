'use client';
import { useRouter } from 'next/navigation';
import type React from 'react';
import { useTransition } from 'react';

/**
 * Re-renders the server components (failed sections have no cache entry, so
 * only they hit the API). Rendered as a link to "/" so it still works
 * without JavaScript (D-218-6).
 */
export function RetryButton(): React.JSX.Element {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>): void => {
    event.preventDefault();
    if (isPending) {
      return;
    }
    startTransition(() => {
      router.refresh();
    });
  };

  return (
    <a
      href="/"
      onClick={handleClick}
      aria-disabled={isPending}
      className="inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:opacity-60"
    >
      {isPending ? 'Tentando novamente…' : 'Tentar novamente'}
    </a>
  );
}
