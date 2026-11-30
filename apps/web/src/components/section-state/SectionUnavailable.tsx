import { CloudOff } from 'lucide-react';
import type React from 'react';
import { RetryButton } from './RetryButton';

export function SectionUnavailable(): React.JSX.Element {
  return (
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
  );
}
