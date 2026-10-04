import { cn } from '@/lib/utils';

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string])[];
  /** Nombre para lectores de pantalla. */
  label: string;
  className?: string;
}

/**
 * Pestañas de una pantalla (Tablero · Captura · Curva…). Un riel hueso con la
 * opción elegida en blanco: se distingue sin depender del color. En el celular
 * el riel se desliza de lado en vez de partirse en dos renglones.
 */
export function Segmented<T extends string>({ value, onChange, options, label, className }: SegmentedProps<T>) {
  return (
    <div className={cn('-mx-4 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0', className)}>
      <div role="tablist" aria-label={label} className="inline-flex gap-1 rounded-2xl bg-secondary p-1">
        {options.map(([key, text]) => {
          const active = key === value;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(key)}
              className={cn(
                'h-10 shrink-0 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-all',
                active
                  ? 'bg-card text-foreground shadow-sm ring-1 ring-border/70'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
