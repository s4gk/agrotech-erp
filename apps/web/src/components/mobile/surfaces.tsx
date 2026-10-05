import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Piezas del cuerpo de las pantallas móviles (debajo del encabezado verde):
 * tarjetas blancas de radio 20 sobre el menta, pastillas de filtro, insignias
 * y la fila de lista. Ninguna se usa en escritorio.
 */

/** Tarjeta blanca con la sombra larga y suave de la maqueta. */
export function MCard({
  className,
  children,
  as: Tag = 'section',
  ...props
}: React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' }) {
  return (
    <Tag className={cn('rounded-[20px] bg-m-card p-4 text-m-ink shadow-m-card', className)} {...props}>
      {children}
    </Tag>
  );
}

/** Título de sección del cuerpo, con enlace opcional a la derecha («Ver todo»). */
export function MSectionTitle({
  children,
  to,
  linkLabel = 'Ver todo',
}: {
  children: React.ReactNode;
  to?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="m-0 text-xl font-semibold tracking-[-0.01em] text-m-ink">{children}</h2>
      {to && (
        <Link to={to} className="inline-flex min-h-11 items-center text-sm font-medium text-m-mut hover:text-m-ink">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

export type MPillTone = 'danger' | 'warn' | 'ok' | 'neutral' | 'lima' | 'glass';

const PILL_TONES: Record<MPillTone, string> = {
  danger: 'bg-[#fde8e6] text-[#b42318]',
  warn: 'bg-[#fdf1d6] text-[#8a5a00]',
  ok: 'bg-m-hoja text-m-hoja-ink',
  neutral: 'bg-m-bg text-m-ink',
  lima: 'bg-m-lima text-m-lima-ink',
  glass: 'bg-white/[0.18] text-m-hero',
};

/**
 * Insignia redonda. 14 px y no los 13 de la maqueta: la escala de index.css
 * fija 14 px para insignias en el celular.
 */
export function MPill({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: MPillTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold leading-5',
        PILL_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * Pastillas de filtro: la activa en lima, el resto blancas. Se desplazan de
 * lado y se salen por el borde derecho a propósito, para que se note que hay
 * más. 44 px de alto (no los 40 de la maqueta) por el mínimo táctil.
 */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  label,
  tabs,
  className,
}: {
  options: ChipOption<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Para lectores de pantalla: qué se está filtrando. */
  label: string;
  /** Si cambian de sección (ficha, ordeño) y no solo filtran, se anuncian como pestañas. */
  tabs?: boolean;
  className?: string;
}) {
  return (
    <div
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      className={cn('-mr-4 flex gap-2 overflow-x-auto pr-4 scrollbar-none', className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role={tabs ? 'tab' : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-[15px] transition-colors',
              on
                ? 'bg-m-lima font-semibold text-m-lima-ink'
                : 'bg-m-card font-medium text-m-ink shadow-m-chip hover:bg-m-hoja',
            )}
          >
            {o.label}
            {o.count != null && <span className="tabular-nums">· {o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Círculo de ícono verde pálido (listas, menú, acciones). */
export function MIcon({
  children,
  size = 40,
  className,
}: {
  children: React.ReactNode;
  size?: 28 | 32 | 36 | 40 | 44 | 52;
  className?: string;
}) {
  return (
    <span
      className={cn('flex shrink-0 items-center justify-center rounded-full bg-m-hoja text-m-hoja-ink', className)}
      style={{ width: size, height: size }}
    >
      {children}
    </span>
  );
}

/** Lista blanca con filas separadas por una línea menta. */
export function MList({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('rounded-[22px] bg-m-card px-3.5 py-1 text-m-ink shadow-m-card', className)}>{children}</div>
  );
}

/** Fila de lista que lleva a algún lado, con chevrón al final. */
export function MListRow({
  to,
  leading,
  title,
  subtitle,
  trailing,
  className,
}: {
  to: string;
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      to={to}
      className={cn(
        'flex min-h-16 items-center gap-3 border-b border-m-bg py-2 text-m-ink last:border-b-0',
        className,
      )}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{title}</span>
        {subtitle && <span className="block truncate text-sm text-m-mut">{subtitle}</span>}
      </span>
      {trailing}
      <ChevronRight className="h-5 w-5 shrink-0 text-m-mut" aria-hidden />
    </Link>
  );
}

/**
 * Chapeta como protagonista de la fila: el número va en un bloque de 56×44,
 * que es lo que el vaquero lee de lejos. Lima si el animal está en ordeño.
 */
export function TagBlock({ children, lima }: { children: React.ReactNode; lima?: boolean }) {
  return (
    <span
      className={cn(
        'flex h-11 min-w-14 shrink-0 items-center justify-center rounded-[14px] px-1.5 text-sm font-bold tabular-nums',
        lima ? 'bg-m-lima text-m-lima-ink' : 'bg-m-hoja text-m-noche dark:text-m-hoja-ink',
      )}
    >
      {children}
    </span>
  );
}

/**
 * Tarjeta con foto del Panel: imagen arriba con un contador encima, insignia,
 * título y una línea de contexto. Va en una fila que se desplaza de lado.
 */
export function PhotoCard({
  to,
  image,
  imageAlt = '',
  count,
  pill,
  title,
  subtitle,
}: {
  to: string;
  image: string;
  imageAlt?: string;
  count?: number;
  pill?: { label: string; tone: MPillTone };
  title: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      className="flex w-[262px] shrink-0 flex-col gap-2.5 rounded-[22px] bg-m-card px-2.5 pb-3.5 pt-2.5 text-m-ink shadow-m-card"
    >
      <span className="relative block h-[150px] overflow-hidden rounded-2xl bg-m-hoja">
        <img src={image} alt={imageAlt} className="h-full w-full object-cover" loading="lazy" />
        {count != null && (
          <span className="absolute right-2.5 top-2.5 flex h-10 min-w-10 items-center justify-center rounded-full border border-white/25 bg-[rgba(20,32,15,.55)] px-2.5 font-bold tabular-nums text-white">
            {count}
          </span>
        )}
      </span>
      <span className="flex flex-col gap-1 px-1">
        {pill && (
          <MPill tone={pill.tone} className="self-start">
            {pill.label}
          </MPill>
        )}
        <span className="line-clamp-2 text-lg font-semibold leading-6">{title}</span>
        {subtitle && <span className="truncate text-sm text-m-mut">{subtitle}</span>}
      </span>
    </Link>
  );
}

/** Fotos de la finca recortadas de agro_hero_bg.png (public/movil). */
export const FOTOS = {
  potrero: '/movil/potrero.jpg',
  vacas: '/movil/vacas.jpg',
  casa: '/movil/casa.jpg',
  panorama: '/movil/panorama.jpg',
} as const;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * «1 oct», sin el «de» que pone es-CO («1 de oct»): en una columna estrecha
 * del celular ese «de» partía la fecha en dos renglones.
 */
export function diaMes(fecha: Date | string): string {
  const d =
    typeof fecha === 'string'
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? `${fecha}T00:00` : fecha)
      : fecha;
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
}
