import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { MapContainer, TileLayer, Polygon, CircleMarker, Tooltip as LTooltip, useMapEvents, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Pencil, Save, X, Trash2, Crosshair, CloudRain, Thermometer, Droplets, Wind } from 'lucide-react';
import { useFarmMap, useSetPaddockGeometry, useClearPaddockGeometry, useSetFarmLocation, useFarmWeather, type PaddockGeo } from '@/hooks/useGeo';
import { usePaddocks } from '@/hooks/usePaddocks';
import { formatNumber } from '@/lib/utils';
const FarmMap3D = lazy(() => import('./FarmMap3D').then((m) => ({ default: m.FarmMap3D })));
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const STATUS_COLORS: Record<string, string> = {
  AVAILABLE: '#16a34a',
  OCCUPIED: '#ea580c',
  RESTING: '#ca8a04',
  CLOSED: '#6b7280',
};
const STATUS_LABELS: Record<string, string> = {
  AVAILABLE: 'Disponible',
  OCCUPIED: 'Ocupado',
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

type View = 'street' | 'satellite' | '3d';
const VIEW_LABELS: Record<View, string> = { street: 'Mapa', satellite: 'Satélite', '3d': '3D' };

type Mode = 'view' | 'drawPaddock' | 'setFarm';

function ClickCapture({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function FlyToPaddock({ ring }: { ring: Array<[number, number]> | null }) {
  const map = useMap();
  useEffect(() => {
    if (ring && ring.length) map.fitBounds(ring, { padding: [40, 40], maxZoom: 18 });
  }, [ring, map]);
  return null;
}

export function FarmMapPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const { data, isLoading } = useFarmMap(farmId);
  const setGeometry = useSetPaddockGeometry(farmId);
  const clearGeometry = useClearPaddockGeometry(farmId);
  const setFarmLocation = useSetFarmLocation(farmId);

  const hasLocation = !!(data?.farm.latitude && data?.farm.longitude);
  const weather = useFarmWeather(farmId, hasLocation);

  const [params, setParams] = useSearchParams();
  const selectedId = params.get('paddock');
  const select = (id: string | null) => setParams(id ? { paddock: id } : {}, { replace: true });
  const { data: paddockList = [] } = usePaddocks(farmId);
  const [view, setView] = useState<View>('satellite');
  const [mode, setMode] = useState<Mode>('view');
  const [drawPaddockId, setDrawPaddockId] = useState<string>('');
  const [draftPts, setDraftPts] = useState<Array<[number, number]>>([]); // [lat, lng]

  const center = useMemo<[number, number]>(
    () => (data ? [data.center.lat, data.center.lng] : [4.5709, -74.2973]),
    [data],
  );

  const handleMapClick = (lat: number, lng: number) => {
    if (mode === 'drawPaddock' && drawPaddockId) {
      setDraftPts((p) => [...p, [lat, lng]]);
    } else if (mode === 'setFarm') {
      setFarmLocation.mutate({ latitude: +lat.toFixed(7), longitude: +lng.toFixed(7) });
      setMode('view');
    }
  };

  const saveDraft = () => {
    if (draftPts.length < 3 || !drawPaddockId) return;
    // GeoJSON espera [lng, lat] y anillo cerrado
    const ring = draftPts.map(([lat, lng]) => [lng, lat]);
    ring.push(ring[0]!);
    setGeometry.mutate(
      { paddockId: drawPaddockId, geometry: { type: 'Polygon', coordinates: [ring] } },
      { onSuccess: () => cancelDraw() },
    );
  };

  const cancelDraw = () => {
    setMode('view');
    setDraftPts([]);
    setDrawPaddockId('');
  };

  const paddocksWithGeo = data?.paddocks.filter((p) => p.geometry) ?? [];
  const paddocksWithout = data?.paddocks.filter((p) => !p.geometry) ?? [];

  const selected = data?.paddocks.find((p) => p.id === selectedId) ?? null;
  const selectedRing = selected?.geometry
    ? selected.geometry.coordinates[0]!.map(([lng, lat]) => [lat, lng] as [number, number])
    : null;
  const detail = paddockList.find((p) => p.id === selectedId);
  const current = detail?.occupations?.find((o) => !o.actualEndDate);
  const elapsed = current ? Math.floor((Date.now() - new Date(current.startDate).getTime()) / 86_400_000) : null;

  if (isLoading) return <p className="text-sm text-muted-foreground">Cargando mapa…</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Finca no encontrada.</p>;

  return (
    <PageContainer>
      <PageHeader
        icon={MapPin}
        title={`Mapa de ${data.farm.name}`}
        description={`${paddocksWithGeo.length} de ${data.paddocks.length} potreros georreferenciados${hasLocation ? ' · finca ubicada' : ''}`}
        actions={
          <Button
            variant={mode === 'setFarm' ? 'default' : 'outline'}
            onClick={() => (mode === 'setFarm' ? setMode('view') : setMode('setFarm'))}
          >
            <Crosshair className="h-4 w-4" />
            {mode === 'setFarm' ? 'Clic en el mapa…' : 'Ubicar finca'}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        {/* Mapa */}
        <div className="relative overflow-hidden rounded-xl border border-border shadow-sm lg:col-span-3" style={{ height: 540 }}>
          <div className="absolute right-3 top-3 z-[1000] flex overflow-hidden rounded-lg border border-border bg-background text-xs shadow" style={view === '3d' ? { top: 'auto', bottom: 24 } : undefined}>
            {(Object.keys(VIEW_LABELS) as View[]).map((v) => (
              <button
                key={v}
                onClick={() => { setView(v); if (v === '3d') cancelDraw(); }}
                className={`px-3 py-1.5 ${view === v ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              >
                {VIEW_LABELS[v]}
              </button>
            ))}
          </div>
          {view === '3d' ? (
            <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Cargando 3D…</p>}>
              <FarmMap3D
                paddocks={data.paddocks}
                center={center}
                farmName={data.farm.name}
                farmPoint={hasLocation ? [Number(data.farm.latitude), Number(data.farm.longitude)] : null}
                temperature={weather.data?.current?.temperature_2m ?? null}
                selectedId={selectedId}
                onSelect={select}
              />
            </Suspense>
          ) : (
          <MapContainer center={center} zoom={hasLocation || paddocksWithGeo.length ? 15 : 6} style={{ height: '100%', width: '100%' }}>
            {view === 'satellite' ? (
              <TileLayer
                key="sat"
                attribution="Imagen © Esri, Maxar"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
            ) : (
              <TileLayer key="osm" attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            )}
            <ClickCapture onClick={handleMapClick} />
            <FlyToPaddock ring={selectedRing} />

            {paddocksWithGeo.map((p) => {
              const ring = p.geometry!.coordinates[0]!.map(([lng, lat]) => [lat, lng] as [number, number]);
              const color = STATUS_COLORS[p.status] ?? '#16a34a';
              return (
                <Polygon
                  key={p.id}
                  positions={ring}
                  eventHandlers={{ click: () => mode === 'view' && select(p.id) }}
                  pathOptions={{ color: p.id === selectedId ? '#ffffff' : color, fillColor: color, fillOpacity: p.id === selectedId ? 0.55 : 0.35, weight: p.id === selectedId ? 4 : 2 }}
                >
                  <LTooltip>
                    <div className="text-xs">
                      <strong>{p.name}</strong>
                      <br />
                      {STATUS_LABELS[p.status] ?? p.status} · {p.areaHa ? `${formatNumber(p.areaHa, 2)} ha` : 's/área'}
                    </div>
                  </LTooltip>
                </Polygon>
              );
            })}

            {draftPts.length > 0 && (
              <Polygon positions={draftPts} pathOptions={{ color: '#7c3aed', dashArray: '6', fillOpacity: 0.2, weight: 2 }} />
            )}

            {hasLocation && (
              <CircleMarker
                center={[Number(data.farm.latitude), Number(data.farm.longitude)]}
                radius={8}
                pathOptions={{ color: '#0f4520', fillColor: '#166534', fillOpacity: 1, weight: 2 }}
              >
                <LTooltip permanent direction="top">
                  {data.farm.name}
                </LTooltip>
              </CircleMarker>
            )}
          </MapContainer>
          )}
        </div>

        {/* Panel lateral */}
        <div className="space-y-4">
          {selectedId && (
            <Card className="p-4">
              <div className="mb-2 flex items-start justify-between">
                <h3 className="text-sm font-semibold text-foreground">{selected?.name ?? detail?.name ?? 'Potrero'}</h3>
                <button onClick={() => select(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
              </div>
              {selected && (
                <dl className="space-y-1 text-xs">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Estado</dt><dd>{STATUS_LABELS[selected.status] ?? selected.status}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Área</dt><dd>{selected.areaHa ? `${formatNumber(selected.areaHa, 2)} ha` : selected.hectares ? `${selected.hectares} ha` : '—'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Forraje</dt><dd>{selected.mainForage ?? '—'}</dd></div>
                </dl>
              )}
              {current && (
                <div className="mt-3 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <strong>Día {elapsed}</strong> / {current.plannedDays}
                  {current.batchLabel && ` · ${current.batchLabel}`}
                  {current.headCount ? ` · ${current.headCount} cabezas` : ''}
                  {elapsed != null && elapsed > current.plannedDays && ' · Sobrepastoreo'}
                </div>
              )}
              {detail && detail.occupations.length > 0 && (
                <div className="mt-3 border-t border-border pt-2">
                  <p className="mb-1 text-[11px] font-medium text-muted-foreground">Rotación reciente</p>
                  {detail.occupations.slice(0, 4).map((o) => (
                    <div key={o.id} className="flex justify-between text-[11px]">
                      <span>{new Date(o.startDate).toLocaleDateString('es-CO')}{o.batchLabel ? ` · ${o.batchLabel}` : ''}</span>
                      <span className="text-muted-foreground">{o.actualEndDate ? 'terminada' : 'en curso'}</span>
                    </div>
                  ))}
                </div>
              )}
              {detail?.notes && <p className="mt-2 text-[11px] text-muted-foreground">{detail.notes}</p>}
              {!selected?.geometry && <p className="mt-2 text-xs text-muted-foreground">Este potrero aún no está dibujado en el mapa.</p>}
              <Button size="sm" variant="outline" className="mt-3 w-full" asChild>
                <Link to={`/farms/${farmId}/paddocks`}>Gestionar potrero</Link>
              </Button>
            </Card>
          )}
          {/* Clima */}
          <Card className="p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <CloudRain className="h-4 w-4 text-blue-500" />
              Clima
            </h3>
            {!hasLocation ? (
              <p className="text-xs text-muted-foreground">Ubica la finca en el mapa para ver el pronóstico.</p>
            ) : weather.isLoading ? (
              <p className="text-xs text-muted-foreground">Consultando Open-Meteo…</p>
            ) : weather.isError ? (
              <p className="text-xs text-muted-foreground">No se pudo obtener el clima.</p>
            ) : weather.data?.current ? (
              <>
                <div className="mb-2 flex items-center gap-3">
                  <Thermometer className="h-7 w-7 text-orange-500" />
                  <div>
                    <p className="text-2xl font-bold leading-none text-foreground">
                      {formatNumber(weather.data.current.temperature_2m, 1)}°C
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {WMO[weather.data.current.weather_code] ?? '—'}
                    </p>
                  </div>
                </div>
                <div className="mb-3 flex gap-3 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1"><Droplets className="h-3 w-3" />{weather.data.current.relative_humidity_2m}%</span>
                  <span className="flex items-center gap-1"><Wind className="h-3 w-3" />{formatNumber(weather.data.current.wind_speed_10m, 0)} km/h</span>
                  <span className="flex items-center gap-1"><CloudRain className="h-3 w-3" />{formatNumber(weather.data.current.precipitation, 1)} mm</span>
                </div>
                {weather.data.daily && (
                  <div className="space-y-1">
                    {weather.data.daily.time.slice(0, 5).map((day, i) => {
                      const d = weather.data!.daily!;
                      const tMin = d.temperature_2m_min[i] ?? 0;
                      const tMax = d.temperature_2m_max[i] ?? 0;
                      const prob = d.precipitation_probability_max[i] ?? 0;
                      return (
                        <div key={day} className="flex items-center justify-between text-[11px]">
                          <span className="capitalize text-muted-foreground">
                            {new Date(day + 'T00:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric' })}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-blue-500">{prob}%</span>
                            <span className="font-medium text-foreground">
                              {Math.round(tMin)}° / {Math.round(tMax)}°
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : null}
          </Card>

          {/* Dibujar potreros */}
          <Card className="p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Pencil className="h-4 w-4 text-violet-500" />
              Georreferenciar potreros
            </h3>

            {mode === 'drawPaddock' ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Clic en el mapa para marcar vértices ({draftPts.length} puntos). Mínimo 3.
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={saveDraft}
                    disabled={draftPts.length < 3 || setGeometry.isPending}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Guardar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDraftPts((p) => p.slice(0, -1))}
                    disabled={!draftPts.length}
                  >
                    Deshacer
                  </Button>
                  <Button size="icon" variant="outline" onClick={cancelDraw}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {paddocksWithout.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">Selecciona un potrero para dibujar su polígono:</p>
                    <div className="space-y-1">
                      {paddocksWithout.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => {
                            select(p.id);
                            setDrawPaddockId(p.id);
                            setDraftPts([]);
                            setMode('drawPaddock');
                          }}
                          className="w-full rounded-lg border border-border px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted"
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Todos los potreros están georreferenciados.</p>
                )}
              </>
            )}

            {/* Lista georreferenciados */}
            {paddocksWithGeo.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-border pt-3">
                {paddocksWithGeo.map((p: PaddockGeo) => (
                  <div key={p.id} className={`flex items-center justify-between rounded px-1 text-xs ${p.id === selectedId ? 'bg-muted' : ''}`}>
                    <span className="flex cursor-pointer items-center gap-1.5" onClick={() => select(p.id)}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLORS[p.status] ?? '#16a34a' }} />
                      {p.name}
                    </span>
                    <span className="flex items-center gap-2 text-muted-foreground">
                      {p.areaHa ? `${formatNumber(p.areaHa, 2)} ha` : ''}
                      <button onClick={() => clearGeometry.mutate(p.id)} className="text-muted-foreground/60 hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
