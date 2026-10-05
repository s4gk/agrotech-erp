import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRegisterHero } from '@/components/mobile/mobile-chrome';

/**
 * Encabezado verde del celular: degradado de potrero al atardecer y curva de
 * 28 px abajo. Es la pieza que da identidad a la app móvil (docs/diseno-movil).
 *
 * Solo existe por debajo de `md`: en escritorio la pantalla sigue con su
 * PageHeader de siempre. Se come el padding del <main> con márgenes negativos
 * para llegar de borde a borde, como en la maqueta.
 *
 * Va FUERA del PageContainer, antes que él: dentro, el `space-y` del
 * contenedor le daría margen arriba al primer elemento visible de escritorio
 * aunque el encabezado esté oculto, y el escritorio bajaría 24 px.
 */
export function MobileHero({ children, className }: { children: React.ReactNode; className?: string }) {
  useRegisterHero();
  return <HeroShell className={className}>{children}</HeroShell>;
}

/** El mismo encabezado sin avisar al armazón: lo usa el genérico (FallbackHero). */
export function HeroShell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <header
      className={cn(
        'relative -mx-4 -mt-4 mb-5 flex flex-col gap-4 rounded-b-[28px] bg-m-hero px-4 py-5 text-m-hero md:hidden',
        className,
      )}
    >
      {children}
    </header>
  );
}

/** Texto secundario sobre el verde: blanco cálido al 74 %. */
export const heroMuted = 'text-m-hero/75';

type HeroButtonTone = 'glass' | 'lima' | 'sombra';

const HERO_BUTTON_TONES: Record<HeroButtonTone, string> = {
  glass: 'border border-white/20 bg-white/[0.12] text-m-hero hover:bg-white/20',
  lima: 'bg-m-lima text-m-lima-ink hover:bg-m-lima/90',
  // Sobre una foto: más oscuro para que se lea encima del cielo.
  sombra: 'border border-white/25 bg-[rgba(20,32,15,.4)] text-m-hero hover:bg-[rgba(20,32,15,.6)]',
};

export function heroButtonClass(tone: HeroButtonTone = 'glass') {
  return cn(
    'relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors',
    HERO_BUTTON_TONES[tone],
  );
}

/** Botón redondo de 44 px del encabezado: volver, buscar con RFID, nueva tarea. */
export const HeroButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: HeroButtonTone }
>(({ tone = 'glass', className, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(heroButtonClass(tone), className)} {...props} />
));
HeroButton.displayName = 'HeroButton';

export function HeroLink({
  to,
  tone = 'glass',
  className,
  ...props
}: React.ComponentProps<typeof Link> & { tone?: HeroButtonTone }) {
  return <Link to={to} className={cn(heroButtonClass(tone), className)} {...props} />;
}

/**
 * Fila de arriba del encabezado: volver (opcional), rótulo pequeño + título,
 * y acciones a la derecha.
 *
 * `back` puede ser una ruta o `true` para volver a la pantalla anterior. Con
 * un enlace directo (abierto desde WhatsApp, por ejemplo) no hay «anterior»,
 * así que entonces se va a `fallback`.
 */
export function HeroBar({
  back,
  backLabel = 'Volver',
  eyebrow,
  title,
  size = 'md',
  actions,
  leading,
}: {
  back?: string | true;
  backLabel?: string;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  /** `lg` (26 px) para las pantallas de pestaña; `md` (22 px) para las de detalle. */
  size?: 'md' | 'lg';
  actions?: React.ReactNode;
  leading?: React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="flex items-center gap-3">
      {back === true ? (
        <HeroButton
          aria-label={backLabel}
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/dashboard'))}
        >
          <ArrowLeft className="h-5 w-5" />
        </HeroButton>
      ) : back ? (
        <HeroLink to={back} aria-label={backLabel}>
          <ArrowLeft className="h-5 w-5" />
        </HeroLink>
      ) : null}
      {leading}
      <div className="min-w-0 flex-1">
        {eyebrow && <div className={cn('truncate text-sm', heroMuted)}>{eyebrow}</div>}
        <h1
          className={cn(
            'm-0 truncate font-semibold',
            size === 'lg' ? 'text-[26px] leading-8 tracking-[-0.02em]' : 'text-[22px] leading-7',
          )}
        >
          {title}
        </h1>
      </div>
      {actions}
    </div>
  );
}

/** Tarjeta translúcida del encabezado: blanco al 9 % con borde al 16 %. */
export function GlassCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('flex flex-col gap-3.5 rounded-[22px] border border-white/[0.16] bg-white/[0.09] p-4', className)}>
      {children}
    </section>
  );
}

/** La cifra protagonista: 56 px con su unidad pequeña arriba a la derecha. */
export function BigFigure({
  value,
  unit,
  aside,
  size = 'xl',
}: {
  value: React.ReactNode;
  unit?: React.ReactNode;
  /** Lo que va a la derecha, alineado abajo (variación, fecha). */
  aside?: React.ReactNode;
  /** `xl` 56 px (Panel, Ordeño); `lg` 40 px (montos de dinero, que son más largos). */
  size?: 'xl' | 'lg';
}) {
  return (
    <div className="flex items-end justify-between gap-2">
      <div className="flex min-w-0 items-start gap-1">
        <span
          className={cn(
            'font-medium tabular-nums',
            size === 'xl' ? 'text-[56px] leading-[56px] tracking-[-0.04em]' : 'text-[40px] leading-[46px] tracking-[-0.03em]',
          )}
        >
          {value}
        </span>
        {unit && <span className="mt-1.5 text-base font-medium">{unit}</span>}
      </div>
      {aside && <div className="min-w-0 text-right text-sm">{aside}</div>}
    </div>
  );
}

export type GlassTone = 'danger' | 'ok' | 'warn';

const GLASS_TONES: Record<GlassTone, string> = {
  danger: 'text-[#ffb4a8]',
  ok: 'text-[#c8f0a0]',
  warn: 'text-[#ffd88a]',
};

export const glassToneClass = (tone?: GlassTone) => (tone ? GLASS_TONES[tone] : '');

/**
 * Fila de tres datos con divisores verticales, dentro o fuera de la tarjeta
 * translúcida. `big` es la variante de Tareas: la cifra a 28 px.
 */
export function GlassStats({
  items,
  big,
  className,
}: {
  items: { label: string; value: React.ReactNode; tone?: GlassTone }[];
  big?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex', className)}>
      {items.map((it, i) => (
        <div
          key={it.label}
          className={cn('flex min-w-0 flex-1 flex-col gap-0.5 px-3', i === 0 ? 'pl-0' : 'border-l border-white/[0.18]')}
        >
          <span className={cn('truncate text-xs', heroMuted)}>{it.label}</span>
          <span
            className={cn(
              'truncate tabular-nums',
              big ? 'text-[28px] font-medium leading-[34px]' : 'font-semibold',
              glassToneClass(it.tone),
            )}
          >
            {it.value}
          </span>
        </div>
      ))}
    </div>
  );
}
