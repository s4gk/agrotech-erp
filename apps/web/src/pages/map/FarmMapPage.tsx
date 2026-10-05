import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ArrowLeft, ArrowUpRight, ChevronDown, ChevronUp, Cloud, CloudRain, CloudSun, Compass, Crosshair, Droplets,
  Expand, Map as MapIcon, Minus, Pencil, Plus, Save, Search, Sparkles, Star, Sun, Thermometer, Trash2, Users, X,
  CloudLightning, CloudFog, Undo2, AlertTriangle, Fence,
} from 'lucide-react';
import {
  useFarmMap, useSetPaddockGeometry, useClearPaddockGeometry, useSetFarmLocation, useFarmWeather,
  useSetFarmBoundary, useClearFarmBoundary,
} from '@/hooks/useGeo';
import { ringAreaHa, ringInside, ringsOverlap } from '@/lib/geo-utils';
import { usePaddocks, usePaddockSummary, usePaddockAnimals, type Paddock } from '@/hooks/usePaddocks';
import { SatelliteMap, MiniMap, STATUS_COLORS, type MapPaddock, type SatelliteMapHandle } from '@/components/map/SatelliteMap';
import { cn, formatNumber } from '@/lib/utils';
import { Loading } from '@/components/ui/loading';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { FarmSwitcher } from '@/components/layout/FarmSwitcher';
import { useRegisterHero } from '@/components/mobile/mobile-chrome';

/**
 * En el celular el mapa ocupa la pantalla entera (maqueta Mapa.dc.html): los
 * controles flotan encima en píldoras verde noche translúcidas y la barra de
 * navegación pasa por encima del satélite. Esta es la clase de esas píldoras.
 */
const PILDORA_MAPA =
  'max-md:h-11 max-md:w-11 max-md:rounded-full max-md:border-white/20 max-md:bg-[rgba(36,56,30,.82)] max-md:text-m-hero max-md:backdrop-blur-sm';
const EN_CELULAR = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

const STATUS_LABELS: Record<string, string> = {
  AVAILABLE: 'Disponible',
  OCCUPIED: 'Con ganado',
  RESTING: 'En descanso',
  CLOSED: 'Cerrado',
};

// Códigos WMO de Open-Meteo → descripción
const WMO: Record<number, string> = {
  0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado',
  45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna ligera', 53: 'Llovizna', 55: 'Llovizna intensa',
  61: 'Lluvia ligera', 63: 'Lluvia', 65: 'Lluvia fuerte', 80: 'Chubascos', 81: 'Chubascos', 82: 'Chubascos fuertes',
  95: 'Tormenta', 96: 'Tormenta con granizo', 99: 'Tormenta fuerte',
};

function WeatherIcon({ code, className }: { code: number; className?: string }) {
  const I = code === 0 ? Sun : code <= 2 ? CloudSun : code === 3 ? Cloud : code <= 48 ? CloudFog : code >= 95 ? CloudLightning : CloudRain;
  return <I className={className} />;
}

/**
 * Estado que se pinta: un potrero marcado «Disponible» pero con animales
 * asignados está, en la práctica, ocupado (pasa con las altas por RFID, que
 * asignan potrero sin abrir ocupación).
 */
const efectivo = (status: string, heads: number) => (status === 'AVAILABLE' && heads > 0 ? 'OCCUPIED' : status);

/** Descanso recomendado para pasturas tropicales antes de volver a pastorear. */
const DIAS_DESCANSO_META = 35;

const DAY = 86_400_000;

/** Id del borrador cuando lo que se dibuja es el lindero y no un potrero. */
const LINDERO = '__lindero__';

// Misma escala que el resto del sistema: rótulo de KPI de StatCard, título de
// CardTitle y cifra de StatCard.
const LABEL = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';
const TITLE = 'text-base font-semibold leading-tight tracking-tight text-foreground';
const AXIS_TICK = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };
const fmtDate = (d: Date) => d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: '2-digit' });

type Mode = 'view' | 'draw' | 'setFarm';

export function FarmMapPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = useFarmMap(farmId);
  const { data: paddockList } = usePaddocks(farmId);
  const { data: summary } = usePaddockSummary(farmId);
  const setGeometry = useSetPaddockGeometry(farmId);
  const clearGeometry = useClearPaddockGeometry(farmId);
  const setFarmLocation = useSetFarmLocation(farmId);
  const setBoundary = useSetFarmBoundary(farmId);
  const clearBoundary = useClearFarmBoundary(farmId);
  const confirm = useConfirm();
  // El mapa va de borde a borde: sin el encabezado verde genérico encima.
  useRegisterHero();

  const hasLocation = !!(data?.farm.latitude && data?.farm.longitude);
  const weather = useFarmWeather(farmId, hasLocation);

  const mapRef = useRef<SatelliteMapHandle>(null);
  const mapBoxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<Mode>('view');
  const [drawPaddockId, setDrawPaddockId] = useState('');
  // Borrador [lat, lng] + historial para deshacer (cada clic, arrastre o borrado es un paso).
  const [draft, setDraft] = useState<{ pts: Array<[number, number]>; past: Array<Array<[number, number]>> }>({ pts: [], past: [] });
  const draftPts = draft.pts;
  const pushDraft = (next: Array<[number, number]>) => setDraft((d) => ({ pts: next, past: [...d.past, d.pts] }));
  const undoDraft = () => setDraft((d) => (d.past.length ? { pts: d.past[d.past.length - 1]!, past: d.past.slice(0, -1) } : d));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [is3D, setIs3D] = useState(false);
  const [query, setQuery] = useState('');
  const [drawMenu, setDrawMenu] = useState(false);
  const [viewCenter, setViewCenter] = useState<[number, number] | null>(null);

  const center = useMemo<[number, number]>(() => (data ? [data.center.lat, data.center.lng] : [4.5709, -74.2973]), [data]);
  const byId = useMemo(() => new Map((paddockList ?? []).map((p) => [p.id, p])), [paddockList]);

  const mapPaddocks = useMemo<MapPaddock[]>(
    () =>
      (data?.paddocks ?? [])
        // El que se está editando se oculta: lo reemplaza el borrador con sus puntos.
        .filter((p) => p.geometry && !(mode === 'draw' && p.id === drawPaddockId))
        .map((p) => {
          const heads = byId.get(p.id)?.headCount ?? 0;
          return {
            id: p.id,
            name: p.name,
            status: efectivo(p.status, heads),
            ring: p.geometry!.coordinates[0]!,
            subtitle: heads ? `${heads} cabezas` : STATUS_LABELS[p.status] ?? p.status,
          };
        }),
    [data, byId, mode, drawPaddockId],
  );
  const paddocksWithout = data?.paddocks.filter((p) => !p.geometry) ?? [];
  const boundaryRing = data?.farm.boundary?.coordinates[0] ?? null;
  const editingBoundary = mode === 'draw' && drawPaddockId === LINDERO;

  // Uso del suelo y avisos de geometría (potrero fuera del lindero o montado sobre otro).
  const land = useMemo(() => {
    const drawn = (data?.paddocks ?? []).filter((p) => p.geometry);
    const ring = (p: (typeof drawn)[number]) => p.geometry!.coordinates[0]!;
    const paddockHa = drawn.reduce((s, p) => s + (p.areaHa ?? ringAreaHa(ring(p))), 0);
    const outside = boundaryRing ? drawn.filter((p) => !ringInside(ring(p), boundaryRing)) : [];
    const overlaps: Array<[typeof drawn[number], typeof drawn[number]]> = [];
    for (let i = 0; i < drawn.length; i++)
      for (let j = i + 1; j < drawn.length; j++)
        if (ringsOverlap(ring(drawn[i]!), ring(drawn[j]!))) overlaps.push([drawn[i]!, drawn[j]!]);
    return { paddockHa, outside, overlaps };
  }, [data, boundaryRing]);
  const statusOf = (id: string, status: string) => efectivo(status, byId.get(id)?.headCount ?? 0);
  const counts = (data?.paddocks ?? []).reduce<Record<string, number>>((acc, p) => {
    const st = statusOf(p.id, p.status);
    acc[st] = (acc[st] ?? 0) + 1;
    return acc;
  }, {});
  const occupiedCount = counts.OCCUPIED ?? 0;

  // «/» enfoca el buscador, Esc cierra la ficha o el dibujo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (mode !== 'view') cancelDraw();
        else setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const select = (id: string | null) => {
    setSelectedId(id);
    if (id) mapRef.current?.flyToPaddock(id);
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (mode === 'draw' && drawPaddockId) pushDraft([...draftPts, [lat, lng]]);
    else if (mode === 'setFarm') {
      setFarmLocation.mutate({ latitude: +lat.toFixed(7), longitude: +lng.toFixed(7) });
      setMode('view');
    } else setSelectedId(null);
  };

  /** Dibujar de cero, o editar el contorno guardado (de un potrero o del lindero). */
  const startDraw = (id: string) => {
    const ring = (id === LINDERO ? boundaryRing : data?.paddocks.find((p) => p.id === id)?.geometry?.coordinates[0]) ?? [];
    // El anillo GeoJSON viene cerrado (último = primero): el borrador no repite.
    const open = ring.length > 1 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1] ? ring.slice(0, -1) : ring;
    setDrawPaddockId(id);
    setDraft({ pts: open.map(([lng, lat]) => [lat!, lng!] as [number, number]), past: [] });
    setSelectedId(null);
    setDrawMenu(false);
    setMode('draw');
  };

  const cancelDraw = () => {
    setMode('view');
    setDraft({ pts: [], past: [] });
    setDrawPaddockId('');
  };

  const saveDraft = () => {
    if (draftPts.length < 3 || !drawPaddockId) return;
    const ring = draftPts.map(([lat, lng]) => [lng, lat]);
    ring.push(ring[0]!); // GeoJSON: [lng, lat] y anillo cerrado
    const id = drawPaddockId;
    if (id === LINDERO) {
      setBoundary.mutate({ type: 'Polygon', coordinates: [ring] }, { onSuccess: () => { cancelDraw(); mapRef.current?.fitAll(); } });
      return;
    }
    setGeometry.mutate(
      { paddockId: id, geometry: { type: 'Polygon', coordinates: [ring] } },
      { onSuccess: () => { cancelDraw(); setSelectedId(id); } },
    );
  };

  const removeBoundary = async () => {
    const ok = await confirm({
      title: 'Quitar el lindero',
      description: 'Se borra el contorno de la finca. Los potreros quedan como están.',
      confirmLabel: 'Quitar',
      destructive: true,
    });
    if (ok) clearBoundary.mutate();
  };

  const runSearch = () => {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const hit = mapPaddocks.find((p) => p.name.toLowerCase().includes(q));
    if (hit) select(hit.id);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else mapBoxRef.current?.requestFullscreen?.();
  };

  if (isLoading) return <Loading label="Cargando el mapa…" className="text-left" />;
  if (!data) return <p className="text-sm text-muted-foreground">Finca no encontrada.</p>;

  const selected = data.paddocks.find((p) => p.id === selectedId) ?? null;
  const drawingName = editingBoundary ? 'Lindero de la finca' : data.paddocks.find((p) => p.id === drawPaddockId)?.name;
  const draftHa = draftPts.length >= 3 ? ringAreaHa(draftPts.map(([lat, lng]) => [lng, lat])) : null;
  const boundaryHa = data.farm.boundaryAreaHa;
  const registeredHa = data.farm.hectares;
  const suggestions = query.trim()
    ? mapPaddocks.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6)
    : [];

  return (
    <div className="-m-4 grid grid-cols-1 bg-muted/60 md:-m-6 md:h-[calc(100dvh-3.5rem)] md:grid-cols-[400px_1fr] md:overflow-hidden">
      {/* ── Panel izquierdo ─────────────────────────────────────────────── */}
      <aside className="order-2 space-y-3 p-3 md:order-1 md:overflow-y-auto">
        {/* En el celular volver y la finca van flotando sobre el mapa. */}
        <div className="flex items-center justify-between gap-2 max-md:hidden">
          <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" /> Volver
          </Button>
          <div className="flex items-center gap-2">
            <span className="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-xs font-medium shadow-sm">
              <span className={cn('h-2 w-2 rounded-full', occupiedCount ? 'bg-green-500' : 'bg-muted-foreground/40')} />
              {occupiedCount} {occupiedCount === 1 ? 'potrero con ganado' : 'potreros con ganado'}
            </span>
            <Button
              variant={mode === 'setFarm' ? 'default' : 'outline'}
              size="sm"
              className="h-9 w-9 px-0"
              onClick={() => setMode(mode === 'setFarm' ? 'view' : 'setFarm')}
              title="Ubicar la casa de la finca"
              aria-label="Ubicar la finca en el mapa"
            >
              <Crosshair className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Finca */}
        <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="flex items-center gap-1.5 truncate text-2xl font-bold tracking-tight text-foreground">
                {data.farm.name} <MapIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {hasLocation ? `${formatNumber(data.farm.latitude!, 4)}°, ${formatNumber(data.farm.longitude!, 4)}°` : 'Sin ubicar'}
                {' · '}
                {data.paddocks.filter((p) => p.geometry).length}/{data.paddocks.length} potreros en mapa
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-base font-bold tracking-tight tabular-nums text-foreground">
                {formatNumber(boundaryHa ?? registeredHa ?? summary?.totals.hectares ?? 0, 1)} ha
              </p>
              {summary?.totals.headsPerHectare != null && (
                <p className="flex items-center justify-end gap-0.5 whitespace-nowrap text-xs font-medium text-green-600">
                  <ArrowUpRight className="h-3.5 w-3.5" /> {formatNumber(summary.totals.headsPerHectare, 2)} cab/ha
                </p>
              )}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
            <div className="min-w-0">
              <p className={LABEL}>Lindero</p>
              {boundaryHa != null ? (
                <>
                  <p className="mt-0.5 text-sm text-foreground">
                    <span className="font-semibold tabular-nums">{formatNumber(boundaryHa, 1)} ha</span> medidas
                  </p>
                  {registeredHa != null && (
                    <p className="text-xs text-muted-foreground">
                      Registradas {formatNumber(registeredHa, 1)} ha
                      {Math.abs(boundaryHa - registeredHa) / registeredHa > 0.05 && ` · ${boundaryHa > registeredHa ? '+' : '−'}${formatNumber(Math.abs(boundaryHa - registeredHa), 1)} ha`}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-0.5 text-sm text-muted-foreground">Sin dibujar</p>
              )}
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button variant="outline" size="sm" className="h-9 px-3 text-xs" disabled={mode !== 'view'} onClick={() => startDraw(LINDERO)}>
                <Fence className="h-3.5 w-3.5" /> {boundaryRing ? 'Editar' : 'Dibujar lindero'}
              </Button>
              {boundaryRing && (
                <Button variant="outline" size="sm" className="h-9 w-9 px-0 text-destructive hover:text-destructive" onClick={removeBoundary} aria-label="Quitar el lindero" title="Quitar el lindero">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </section>

        <LandUse
          boundaryHa={boundaryHa}
          paddockHa={land.paddockHa}
          outside={land.outside}
          overlaps={land.overlaps}
          onPick={(id) => select(id)}
        />

        {/* Métricas + rotación */}
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <div className="grid grid-cols-2 divide-x divide-y divide-border [&>*:nth-child(-n+2)]:border-t-0">
            <Metric
              label="Humedad" icon={Droplets}
              value={weather.data?.current ? `${weather.data.current.relative_humidity_2m}%` : '—'}
              rows={[
                ['Prob. lluvia', weather.data?.daily ? `${weather.data.daily.precipitation_probability_max[0] ?? 0}%` : '—'],
              ]}
            />
            <Metric
              label="Temperatura" icon={Thermometer}
              value={weather.data?.current ? `${Math.round(weather.data.current.temperature_2m)}°C` : '—'}
              rows={[
                ['Máx', weather.data?.daily ? `${Math.round(weather.data.daily.temperature_2m_max[0] ?? 0)}°` : '—'],
                ['Mín', weather.data?.daily ? `${Math.round(weather.data.daily.temperature_2m_min[0] ?? 0)}°` : '—'],
              ]}
            />
            <Metric
              label="Cabezas" icon={Users}
              value={formatNumber(summary?.totals.heads ?? 0, 0)}
              rows={[
                ['Ocupados', String(counts.OCCUPIED ?? 0)],
                ['Libres', String(counts.AVAILABLE ?? 0)],
              ]}
            />
            <Metric
              label="Carga animal" icon={Compass}
              value={summary?.totals.headsPerHectare != null ? formatNumber(summary.totals.headsPerHectare, 1) : '—'}
              unit="cab/ha"
              rows={[
                ['Descanso', String(counts.RESTING ?? 0)],
                ['Total', String(data.paddocks.length)],
              ]}
            />
          </div>
          <RotationGauge total={data.paddocks.length} rested={(counts.AVAILABLE ?? 0) + (counts.RESTING ?? 0)} overgrazed={summary?.overgrazed.length ?? 0} />
        </section>

        <OccupancyChart paddocks={paddockList ?? []} onPick={(id) => mapPaddocks.some((p) => p.id === id) && select(id)} />

        <WeatherCard hasLocation={hasLocation} weather={weather} />
      </aside>

      {/* ── Mapa ─────────────────────────────────────────────────────────── */}
      <div ref={mapBoxRef} className="relative order-1 h-[70vh] overflow-hidden bg-neutral-800 max-md:h-[100dvh] md:order-2 md:h-auto">
        <SatelliteMap
          ref={mapRef}
          center={center}
          paddocks={mapPaddocks}
          selectedId={selectedId}
          draft={draftPts}
          onDraftChange={pushDraft}
          drawing={mode !== 'view'}
          farmPoint={hasLocation ? [data.farm.latitude!, data.farm.longitude!] : null}
          boundary={editingBoundary ? null : boundaryRing}
          onSelect={select}
          onMapClick={handleMapClick}
          rightInset={selectedId ? 330 : 0}
          onMoveEnd={setViewCenter}
        />

        {/* Celular: volver y la finca con su superficie, arriba. */}
        <div className="absolute inset-x-4 top-4 z-10 flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Volver"
            className={cn('flex shrink-0 items-center justify-center border', PILDORA_MAPA)}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex h-11 min-w-0 flex-1 items-center gap-1 rounded-full border border-white/20 bg-[rgba(36,56,30,.82)] pl-1.5 pr-4 text-m-hero backdrop-blur-sm">
            <FarmSwitcher tone="hero" className="min-w-0 flex-1" />
            <span className="shrink-0 text-[15px] font-semibold tabular-nums">
              {formatNumber(boundaryHa ?? registeredHa ?? summary?.totals.hectares ?? 0, 1)} ha
            </span>
          </div>
        </div>

        {/* Buscador */}
        <div className="absolute left-3 top-3 w-[min(320px,calc(100%-1.5rem))] max-md:left-4 max-md:top-[72px] max-md:w-[calc(100%-5.5rem)]">
          <label className="flex h-10 items-center gap-2 rounded-md border border-border bg-background/95 px-3 text-sm text-foreground shadow-md backdrop-blur max-md:h-11 max-md:rounded-full max-md:border-white/20 max-md:bg-[rgba(36,56,30,.82)] max-md:text-base max-md:text-m-hero">
            <Search className="h-4 w-4 text-muted-foreground max-md:text-m-hero/70" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runSearch();
                if (e.key === 'Escape') { setQuery(''); searchRef.current?.blur(); }
              }}
              placeholder={EN_CELULAR ? 'Buscar potrero' : 'Escribe «/» para buscar un potrero'}
              className="w-full bg-transparent outline-none placeholder:text-muted-foreground max-md:placeholder:text-m-hero/60"
            />
          </label>
          {suggestions.length > 0 && (
            <div className="mt-1 overflow-hidden rounded-md border border-border bg-popover text-sm text-popover-foreground shadow-lg">
              {suggestions.map((p) => (
                <button key={p.id} onClick={() => { select(p.id); setQuery(''); }} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLORS[p.status] }} />
                  {p.name}
                  <span className="ml-auto text-muted-foreground">{p.subtitle}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Acciones arriba a la derecha. En el celular no: dibujar contornos es
            trabajo de escritorio y ahí arriba van los controles del mapa. */}
        <div className="absolute right-3 top-3 flex items-start gap-2 max-md:hidden">
          {paddocksWithout.length > 0 && mode === 'view' && (
            <div className="relative">
              <button onClick={() => setDrawMenu((v) => !v)} className="flex h-10 items-center gap-2 rounded-lg bg-orange-500 px-3 text-sm font-medium text-white shadow-md hover:bg-orange-600">
                <Plus className="h-4 w-4" /> Dibujar potrero
              </button>
              {drawMenu && (
                <div className="absolute right-0 mt-1 w-56 overflow-hidden rounded-md border border-border bg-popover text-sm text-popover-foreground shadow-lg">
                  <p className={cn(LABEL, 'px-3 pb-1 pt-2')}>Potreros sin contorno</p>
                  {paddocksWithout.map((p) => (
                    <button key={p.id} onClick={() => startDraw(p.id)} className="block w-full px-3 py-2 text-left hover:bg-accent">
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <span className="hidden h-10 items-center gap-3 rounded-md border border-border bg-background/95 px-3 text-xs text-foreground shadow-md xl:flex">
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLORS[k] }} /> {v}
              </span>
            ))}
          </span>
        </div>

        {/* Barra de dibujo / ubicar */}
        {mode !== 'view' && (
          <div className="absolute left-1/2 top-16 flex -translate-x-1/2 items-center gap-2 rounded-md bg-neutral-900/90 p-1.5 pl-3 text-sm font-medium text-white shadow-lg">
            {mode === 'setFarm' ? (
              <>
                <span>Haz clic donde queda la casa de la finca</span>
                <ToolbarBtn onClick={() => setMode('view')} label="Cancelar"><X className="h-4 w-4" /></ToolbarBtn>
              </>
            ) : (
              <>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <Pencil className="h-3.5 w-3.5" />
                    {drawingName} · {draftPts.length} puntos{draftHa != null && ` · ${formatNumber(draftHa, 2)} ha`}
                  </span>
                  <span className="hidden text-xs font-normal text-white/70 sm:block">
                    {draftPts.length < 3
                      ? 'Clic en el mapa para marcar las esquinas'
                      : 'Arrastra los puntos · el punto pequeño agrega uno · doble clic borra'}
                  </span>
                </span>
                <ToolbarBtn onClick={undoDraft} disabled={!draft.past.length} label="Deshacer"><Undo2 className="h-4 w-4" /></ToolbarBtn>
                <button onClick={saveDraft} disabled={draftPts.length < 3 || setGeometry.isPending || setBoundary.isPending} className="flex h-8 items-center gap-1.5 rounded-lg bg-green-600 px-3 font-medium disabled:opacity-40">
                  <Save className="h-3.5 w-3.5" /> Guardar
                </button>
                <ToolbarBtn onClick={cancelDraw} label="Cancelar"><X className="h-4 w-4" /></ToolbarBtn>
              </>
            )}
          </div>
        )}

        {/* Sin potreros dibujados */}
        {mapPaddocks.length === 0 && !boundaryRing && mode === 'view' && (
          <div className="absolute left-1/2 top-1/2 w-[min(340px,90%)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-5 text-center text-sm text-muted-foreground shadow-xl">
            <MapIcon className="mx-auto mb-2 h-7 w-7 text-green-600" />
            <p className={TITLE}>Aún no hay potreros en el mapa</p>
            <p className="mt-1">
              {hasLocation ? 'Usa «Dibujar potrero» y marca sus esquinas sobre la imagen satelital.' : 'Primero ubica la finca con el botón de mira, luego dibuja los potreros.'}
            </p>
          </div>
        )}

        {/* Ficha del potrero */}
        {selected && (
          <PaddockCard
            key={selected.id}
            farmId={farmId!}
            geo={{ ...selected, status: statusOf(selected.id, selected.status) }}
            paddock={byId.get(selected.id)}
            onClose={() => setSelectedId(null)}
            onRedraw={() => startDraw(selected.id)}
            onClear={() => { clearGeometry.mutate(selected.id); setSelectedId(null); }}
          />
        )}

        {/* Mini mapa */}
        <div className="absolute bottom-3 left-3 hidden h-[110px] w-[150px] overflow-hidden rounded-xl border-2 border-white/90 shadow-lg sm:block">
          <MiniMap center={viewCenter ?? center} />
          <span className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-10 -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-white" />
        </div>

        {/* Controles */}
        {/* bottom-24: deja libre la burbuja flotante del asistente, que va encima.
            En el celular suben a la derecha, bajo la finca; pantalla completa y
            zoom sobran (se pellizca). */}
        <div className="absolute bottom-24 right-3 flex flex-col items-end gap-2 max-md:bottom-auto max-md:right-4 max-md:top-[72px]">
          <span className="max-md:hidden">
            <MapBtn onClick={toggleFullscreen} label="Pantalla completa"><Expand className="h-4 w-4" /></MapBtn>
          </span>
          <div className="flex flex-col overflow-hidden rounded-md border border-border bg-background/95 shadow-md max-md:hidden">
            <button onClick={() => mapRef.current?.zoomIn()} aria-label="Acercar" className="flex h-10 w-10 items-center justify-center text-foreground hover:bg-accent"><Plus className="h-4 w-4" /></button>
            <span className="mx-2 h-px bg-border" />
            <button onClick={() => mapRef.current?.zoomOut()} aria-label="Alejar" className="flex h-10 w-10 items-center justify-center text-foreground hover:bg-accent"><Minus className="h-4 w-4" /></button>
          </div>
          <MapBtn onClick={() => { mapRef.current?.resetNorth(); mapRef.current?.fitAll(); }} label="Ver toda la finca"><Compass className="h-4 w-4" /></MapBtn>
          <MapBtn onClick={() => { mapRef.current?.setPitch3D(!is3D); setIs3D(!is3D); }} label={is3D ? 'Vista 2D' : 'Vista 3D con relieve'}>
            <span className="text-sm font-semibold">{is3D ? '2D' : '3D'}</span>
          </MapBtn>
        </div>
      </div>
    </div>
  );
}

// ─── Piezas ────────────────────────────────────────────────────────────────

/** Reparto del lindero (potreros contra el resto) y avisos de geometría. */
function LandUse({ boundaryHa, paddockHa, outside, overlaps, onPick }: {
  boundaryHa: number | null;
  paddockHa: number;
  outside: Array<{ id: string; name: string }>;
  overlaps: Array<[{ id: string; name: string }, { id: string; name: string }]>;
  onPick: (id: string) => void;
}) {
  if (boundaryHa == null && !overlaps.length) return null;
  const rest = boundaryHa != null ? Math.max(0, boundaryHa - paddockHa) : null;
  const pct = boundaryHa ? Math.min(100, (paddockHa / boundaryHa) * 100) : 0;
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
      {boundaryHa != null && (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className={TITLE}>Uso del suelo</h2>
            <span className="text-xs text-muted-foreground">{formatNumber(boundaryHa, 1)} ha en el lindero</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted">
            <span className="h-full bg-green-600" style={{ width: `${pct}%` }} />
            <span className="h-full bg-amber-700/50" style={{ width: `${100 - pct}%` }} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-green-600" /> En potreros</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">{formatNumber(paddockHa, 1)} ha · {formatNumber(pct, 0)}%</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-amber-700/50" /> Sin potrero</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">{formatNumber(rest ?? 0, 1)} ha · {formatNumber(100 - pct, 0)}%</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">Sin potrero: monte, rastrojo, vías, casa y corrales.</p>
        </>
      )}
      {(outside.length > 0 || overlaps.length > 0) && (
        <ul className={cn('space-y-1.5', boundaryHa != null && 'mt-3 border-t border-border pt-3')}>
          {outside.map((p) => (
            <li key={p.id}>
              <button onClick={() => onPick(p.id)} className="flex w-full items-start gap-2 text-left text-xs text-amber-700 hover:underline dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {p.name} se sale del lindero
              </button>
            </li>
          ))}
          {overlaps.map(([a, b]) => (
            <li key={a.id + b.id}>
              <button onClick={() => onPick(a.id)} className="flex w-full items-start gap-2 text-left text-xs text-amber-700 hover:underline dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {a.name} y {b.name} se montan uno sobre otro
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Metric({ label, icon: Icon, value, unit, rows }: {
  label: string; icon: React.ComponentType<{ className?: string }>; value: string; unit?: string; rows: Array<[string, string]>;
}) {
  return (
    <div className="p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className={LABEL}>{label}</p>
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-foreground">
        {value}
        {unit && <span className="ml-1 text-xs font-medium text-muted-foreground">{unit}</span>}
      </p>
      <dl className="mt-1 flex flex-wrap gap-x-3 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-1.5">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="whitespace-nowrap font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Barra de «presión de pastoreo»: rojo = potreros recargados, verde = pasto de sobra. */
function RotationGauge({ total, rested, overgrazed }: { total: number; rested: number; overgrazed: number }) {
  const pct = total ? rested / total : 0;
  const bars = 44;
  const mark = Math.min(bars - 1, Math.round(pct * (bars - 1)));
  const verdict = !total ? 'Sin potreros' : pct >= 0.6 ? 'Buena para rotar' : pct >= 0.35 ? 'Rotación ajustada' : 'Poco pasto libre';
  return (
    <div className="border-t border-border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={TITLE}>Pasto para rotar</h2>
        <span className="text-xs text-muted-foreground">{verdict}</span>
      </div>
      <div className="flex h-7 items-stretch gap-[3px]">
        {Array.from({ length: bars }, (_, i) => {
          const t = i / (bars - 1);
          const hue = 4 + t * 128; // rojo → ámbar → verde
          return (
            <span
              key={i}
              className={cn('flex-1 rounded-[2px]', i === mark && 'ring-2 ring-foreground ring-offset-1')}
              style={{ background: `hsl(${hue} 70% ${i <= mark ? 50 : 82}%)` }}
            />
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-foreground">
        <span>
          {rested} de {total} potreros libres o en descanso
          {overgrazed > 0 && <span className="text-red-600"> · {overgrazed} pasado{overgrazed === 1 ? '' : 's'} de días</span>}
        </span>
      </div>
    </div>
  );
}

/** Cabezas por potrero; rojo si la ocupación ya pasó de los días planeados. */
function OccupancyChart({ paddocks, onPick }: { paddocks: Paddock[]; onPick: (id: string) => void }) {
  const now = Date.now();
  const rows = paddocks.map((p) => {
    const occ = p.occupations?.find((o) => !o.actualEndDate);
    const days = occ ? Math.max(0, Math.floor((now - new Date(occ.startDate).getTime()) / DAY)) : 0;
    const status = efectivo(p.status, p.headCount);
    const over = !!occ && days > occ.plannedDays;
    return { id: p.id, name: p.name.replace(/^potrero\s*/i, 'P'), full: p.name, days, planned: occ?.plannedDays ?? 0, status, heads: p.headCount, over };
  });
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className={TITLE}>Cabezas por potrero</h2>
        <span className="text-xs text-muted-foreground">rojo = pasado de días</span>
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin potreros registrados.</p>
      ) : (
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 0, left: -28, bottom: 0 }}>
              <XAxis dataKey="name" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={0} tickFormatter={(v: string) => (v.length > 6 ? v.slice(0, 5) + '…' : v)} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: 'hsl(var(--muted))' }}
                content={({ active, payload }) => {
                  const r = active && payload?.[0]?.payload as (typeof rows)[number] | undefined;
                  if (!r) return null;
                  return (
                    <div className="rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md">
                      <p className="font-semibold">{r.full}</p>
                      <p className="text-muted-foreground">{r.heads} cabezas · {r.planned ? `${r.days} de ${r.planned} días` : STATUS_LABELS[r.status]}</p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="heads" radius={[4, 4, 0, 0]} minPointSize={3} onClick={(d: { id?: string }) => d.id && onPick(d.id)} className="cursor-pointer">
                {rows.map((r) => (
                  <Cell key={r.id} fill={r.over ? '#ef4444' : STATUS_COLORS[r.status] ?? '#16a34a'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function WeatherCard({ hasLocation, weather }: { hasLocation: boolean; weather: ReturnType<typeof useFarmWeather> }) {
  const d = weather.data?.daily;
  const c = weather.data?.current;
  const series = d ? d.time.map((t, i) => ({
    day: new Date(t + 'T00:00').toLocaleDateString('es-CO', { weekday: 'short' }),
    max: Math.round(d.temperature_2m_max[i] ?? 0),
    min: Math.round(d.temperature_2m_min[i] ?? 0),
    rain: d.precipitation_probability_max[i] ?? 0,
    code: d.weather_code[i] ?? 0,
  })) : [];
  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={TITLE}>Pronóstico del clima</h2>
        <Cloud className="h-4 w-4 text-muted-foreground" />
      </div>
      {!hasLocation ? (
        <p className="text-sm text-muted-foreground">Ubica la finca (botón de mira) para ver el pronóstico.</p>
      ) : weather.isLoading ? (
        <p className="text-sm text-muted-foreground">Consultando Open-Meteo…</p>
      ) : !c || !d ? (
        <p className="text-sm text-muted-foreground">No se pudo obtener el clima.</p>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3">
            <WeatherIcon code={c.weather_code} className="h-7 w-7 text-amber-500" />
            <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">{Math.round(c.temperature_2m)}°</p>
            <div className="text-xs leading-tight text-muted-foreground">
              <p>{WMO[c.weather_code] ?? '—'}</p>
              <p>Viento {formatNumber(c.wind_speed_10m, 0)} km/h</p>
            </div>
          </div>
          <div className="mb-1 grid text-center text-xs text-muted-foreground" style={{ gridTemplateColumns: `repeat(${series.length}, 1fr)` }}>
            {series.map((s) => (
              <div key={s.day} className="flex flex-col items-center gap-0.5">
                <WeatherIcon code={s.code} className="h-4 w-4" />
                <span className="text-blue-500">{s.rain}%</span>
              </div>
            ))}
          </div>
          <div className="h-28">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={0} />
                <YAxis hide domain={['dataMin - 2', 'dataMax + 1']} />
                <Tooltip formatter={(v: number, k: string) => [`${v}°`, k === 'max' ? 'Máx' : 'Mín']} contentStyle={{ fontSize: 12, borderRadius: 6, background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--popover-foreground))' }} />
                <Area type="monotone" dataKey="max" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 4" fill="url(#tempFill)" />
                <Area type="monotone" dataKey="min" stroke="#fbbf24" strokeWidth={1} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}

function PaddockCard({ farmId, geo, paddock, onClose, onRedraw, onClear }: {
  farmId: string;
  geo: { id: string; name: string; status: string; mainForage: string | null; areaHa: number | null; hectares: number | null };
  paddock: Paddock | undefined;
  onClose: () => void;
  onRedraw: () => void;
  onClear: () => void;
}) {
  const [openOcc, setOpenOcc] = useState(true);
  const [openAnimals, setOpenAnimals] = useState(false);
  const animals = usePaddockAnimals(openAnimals ? farmId : null, geo.id);

  const occ = paddock?.occupations?.find((o) => !o.actualEndDate);
  const area = geo.areaHa ?? geo.hectares ?? (paddock?.hectares != null ? Number(paddock.hectares) : null);
  const heads = paddock?.headCount ?? 0;
  const start = occ ? new Date(occ.startDate) : null;
  const end = start && occ ? new Date(start.getTime() + occ.plannedDays * DAY) : null;
  const days = start ? Math.max(0, Math.floor((Date.now() - start.getTime()) / DAY)) : 0;
  const ratio = occ?.plannedDays ? days / occ.plannedDays : 0;

  // Barra «estado del pasto»: con ganado se agota según los días; libre se ve sano.
  const health = occ ? Math.max(0.05, 1 - ratio) : heads > 0 ? 0.6 : geo.status === 'CLOSED' ? 0 : geo.status === 'RESTING' ? 0.7 : 0.9;
  const healthLabel = health >= 0.6 ? 'Bueno' : health >= 0.3 ? 'Regular' : 'Agotado';
  const healthColor = health >= 0.6 ? 'bg-green-600' : health >= 0.3 ? 'bg-amber-500' : 'bg-red-500';

  const tip = occ
    ? ratio > 1
      ? `Lleva ${days - occ.plannedDays} días más de lo planeado: mueve el lote para que el pasto rebrote.`
      : `Saca el ganado hacia el ${end ? fmtDate(end) : 'final del plan'} y deja ${DIAS_DESCANSO_META} días de descanso.`
    : heads > 0
      ? `Tiene ${heads} ${heads === 1 ? 'animal' : 'animales'} pero ninguna ocupación abierta: registra el ingreso en Potreros para llevar la cuenta de días.`
    : geo.status === 'RESTING'
      ? `Dale ${DIAS_DESCANSO_META} días de descanso antes de volver a meter ganado.`
      : geo.status === 'AVAILABLE'
        ? `Listo para recibir ganado${area ? `: con ${formatNumber(area, 1)} ha aguanta bien un lote mediano.` : '.'}`
        : 'Potrero cerrado: no entra en la rotación.';

  return (
    // En el celular, tarjeta blanca de radio 24 encima de la barra flotante.
    <div className="absolute inset-x-3 bottom-3 max-h-[70%] overflow-y-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-2xl max-sm:inset-x-4 max-sm:bottom-[calc(98px+env(safe-area-inset-bottom))] max-sm:z-10 max-sm:max-h-[55%] max-sm:rounded-3xl max-sm:border-0 sm:inset-x-auto sm:bottom-auto sm:right-16 sm:top-16 sm:max-h-[calc(100%-5rem)] sm:w-[280px]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className={cn(TITLE, 'flex flex-wrap items-center gap-x-1.5')}>
            {geo.name}
            {geo.status === 'OCCUPIED' && <Star className="h-4 w-4 fill-amber-400 text-amber-400" />}
          </h3>
          {geo.mainForage && <p className="mt-0.5 text-xs text-muted-foreground">{geo.mainForage}</p>}
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[geo.status] }} />
            {STATUS_LABELS[geo.status]} · #{geo.id.slice(0, 6).toUpperCase()}
          </p>
        </div>
        <button onClick={onClose} aria-label="Cerrar ficha" className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3">
        <div>
          <p className={LABEL}>{occ ? 'Ingreso' : 'Área'}</p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">{start ? fmtDate(start) : area ? `${formatNumber(area, 2)} ha` : '—'}</p>
        </div>
        <div>
          <p className={LABEL}>{occ ? 'Salida prevista' : 'Cabezas'}</p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">{end ? fmtDate(end) : heads}</p>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className={LABEL}>Estado del pasto</span>
          <span className="text-xs font-semibold text-foreground">{healthLabel}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className={cn('h-full rounded-full transition-all', healthColor)} style={{ width: `${health * 100}%` }} />
        </div>
      </div>

      <Collapsible title="Ocupación" open={openOcc} onToggle={() => setOpenOcc((v) => !v)}>
        <Row k="Cabezas" v={String(heads)} />
        <Row k="Lote" v={occ?.batchLabel || '—'} />
        <Row k="Días" v={occ ? `${days} de ${occ.plannedDays}` : '—'} />
        <Row k="Área" v={area ? `${formatNumber(area, 2)} ha` : '—'} />
        <Row k="Carga" v={area && heads ? `${formatNumber(heads / area, 1)} cab/ha` : '—'} />
      </Collapsible>

      <Collapsible title={`Animales (${heads})`} open={openAnimals} onToggle={() => setOpenAnimals((v) => !v)}>
        {animals.isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : !animals.data?.length ? (
          <p className="text-muted-foreground">Ningún animal asignado.</p>
        ) : (
          animals.data.slice(0, 12).map((a) => (
            <Row key={a.id} k={a.name || a.officialTag || a.privateTag || 'Sin chapeta'} v={a.currentWeightKg ? `${formatNumber(Number(a.currentWeightKg), 0)} kg` : a.sex === 'FEMALE' ? 'Hembra' : 'Macho'} />
          ))
        )}
      </Collapsible>

      <div className="mt-3 rounded-lg bg-neutral-900 p-3 text-xs text-white">
        <span className="mb-1.5 inline-flex items-center gap-1 rounded-md bg-green-600 px-2 py-0.5 text-xs font-semibold">
          <Sparkles className="h-3 w-3" /> Sugerencia
        </span>
        <p className="text-neutral-200">{tip}</p>
      </div>

      <div className="mt-3 flex gap-2">
        <Button variant="outline" size="sm" className="flex-1 px-2" onClick={onRedraw}>
          <Pencil className="h-3.5 w-3.5" /> Editar contorno
        </Button>
        <Button variant="outline" size="sm" className="flex-1 px-2 text-destructive hover:text-destructive" onClick={onClear}>
          <Trash2 className="h-3.5 w-3.5" /> Quitar
        </Button>
      </div>
    </div>
  );
}

function Collapsible({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-lg border border-border">
      <button onClick={onToggle} className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold text-foreground">
        {title}
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {open && <div className="mx-2 mb-2 space-y-1.5 rounded-md bg-muted/60 p-2.5 text-xs">{children}</div>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="truncate text-muted-foreground">{k}</span>
      <span className="shrink-0 font-medium tabular-nums text-foreground">{v}</span>
    </div>
  );
}

function ToolbarBtn({ onClick, label, disabled, children }: { onClick: () => void; label: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} title={label} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-40">
      {children}
    </button>
  );
}

function MapBtn({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className={cn('flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background/95 text-foreground shadow-md hover:bg-accent', PILDORA_MAPA)}>
      {children}
    </button>
  );
}
