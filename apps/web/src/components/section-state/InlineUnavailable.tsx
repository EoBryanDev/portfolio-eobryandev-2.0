import type React from 'react';

interface IInlineUnavailableProps {
  readonly children?: React.ReactNode;
  /** Role field keeps the title block height with its own wording. */
  readonly label?: string;
}

/** Hero field fallback; the caller keeps the row and icon around it. */
export function InlineUnavailable({
  children,
  label = 'Indisponível no momento',
}: IInlineUnavailableProps): React.JSX.Element {
  return (
    <span role="status" className="text-sm text-neutral-400">
      {children ?? label}
    </span>
  );
}
