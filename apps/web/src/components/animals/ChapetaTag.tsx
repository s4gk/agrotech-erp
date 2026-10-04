import { cn } from '@/lib/utils';
import { animalTag } from '@/lib/animals';
import type { Animal } from '@/types/animal.types';

/**
 * La chapeta pintada como lo que es: el arete amarillo que el ganadero lee en
 * la oreja del animal. Es lo primero que se busca en una lista, así que va con
 * forma y color propios en vez de ser una celda de texto más.
 */
export function ChapetaTag({
  animal,
  size = 'md',
  className,
}: {
  animal: Pick<Animal, 'officialTag' | 'privateTag'>;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const sinChapeta = !animal.officialTag && !animal.privateTag;
  return (
    <span
      className={cn(
        'inline-flex w-fit max-w-full items-center gap-1.5 rounded-lg rounded-tl-2xl font-bold tabular-nums tracking-wide',
        sinChapeta
          ? 'bg-muted text-muted-foreground'
          : 'bg-brand-accent/90 text-brand-accent-foreground shadow-[inset_0_-2px_0_hsl(var(--foreground)/0.12)]',
        size === 'lg' ? 'px-3.5 py-1.5 text-xl' : 'px-2.5 py-1 text-sm',
        className,
      )}
    >
      {/* el agujero del arete */}
      <span
        aria-hidden
        className={cn(
          'shrink-0 rounded-full bg-background/80',
          size === 'lg' ? 'h-2.5 w-2.5' : 'h-1.5 w-1.5',
        )}
      />
      <span className="truncate">{animalTag(animal)}</span>
    </span>
  );
}
