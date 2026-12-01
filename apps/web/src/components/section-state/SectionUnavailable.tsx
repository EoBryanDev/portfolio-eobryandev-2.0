import { CloudOff } from 'lucide-react';
import type React from 'react';
import { RetryButton } from './RetryButton';

export function SectionUnavailable(): React.JSX.Element {
  return (
    // min-height approximates the loaded section so the fallback never collapses the page (ui-notes §5).
    <div className="flex min-h-80 w-full items-center justify-center md:min-h-[32rem]">
      <div
        role="status"
        className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/3 p-8 text-center backdrop-blur-md"
      >
        <CloudOff aria-hidden="true" className="h-6 w-6 text-neutral-400" />
        <p className="text-base font-semibold text-white">
          Conteúdo temporariamente indisponível
        </p>
        <p className="text-sm text-neutral-400">
          Não foi possível carregar esta seção agora. Tente novamente em
          instantes.
        </p>
        <RetryButton />
      </div>
    </div>
  );
}
