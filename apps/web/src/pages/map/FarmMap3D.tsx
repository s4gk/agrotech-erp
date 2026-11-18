import { useEffect, useRef, useState } from 'react';
import maplibregl, { type Map as MLMap, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Mountain, Compass } from 'lucide-react';
import { formatNumber } from '@/lib/utils';
import type { PaddockGeo } from '@/hooks/useGeo';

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

// Satélite Esri World Imagery + relieve AWS Terrain Tiles (ambos sin API key).
const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagen © Esri, Maxar, Earthstar Geographics',
    },
    dem: {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 14,
      attribution: 'Relieve: Mapzen / AWS Terrain Tiles',
    },
  },
  layers: [
    { id: 'satellite', type: 'raster', source: 'satellite' },
    {
      id: 'hillshade',
      type: 'hillshade',
      source: 'dem',
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#000000' },
    },
  ],
};

interface Props {
  paddocks: PaddockGeo[];
  center: [number, number]; // [lat, lng]
  farmName: string;
  farmPoint?: [number, number] | null; // [lat, lng]
  temperature?: number | null;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}

export function FarmMap3D({ paddocks, center, farmName, farmPoint, temperature, selectedId, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [exaggeration, setExaggeration] = useState(1.5);
  const [ready, setReady] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Crear el mapa una sola vez.
  useEffect(() => {
    if (!box.current) return;
    const map = new maplibregl.Map({
      container: box.current,
      style: STYLE,
      center: [center[1], center[0]],
      zoom: 14.5,
      pitch: 62,
      bearing: -20,
      maxPitch: 80,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.on('load', () => {
      map.setTerrain({ source: 'dem', exaggeration: 1.5 });
      setReady(true);
    });
    return () => {
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Exageración vertical.
  useEffect(() => {
    const map = mapRef.current;
    if (map && ready) map.setTerrain({ source: 'dem', exaggeration });
  }, [exaggeration, ready]);

  // Potreros + marcador de finca.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const features = paddocks
      .filter((p) => p.geometry)
      .map((p) => ({
        type: 'Feature' as const,
        geometry: p.geometry!,
        properties: {
          id: p.id,
          name: p.name,
          status: p.status,
          color: STATUS_COLORS[p.status] ?? '#16a34a',
          area: p.areaHa ?? 0,
          forage: p.mainForage ?? '',
        },
      }));
    const data = { type: 'FeatureCollection' as const, features };

    const src = map.getSource('paddocks') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(data as never);
    } else {
      map.addSource('paddocks', { type: 'geojson', data: data as never });
      map.addLayer({
        id: 'paddocks-fill',
        type: 'fill',
        source: 'paddocks',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.3 },
      });
      map.addLayer({
        id: 'paddocks-extrusion',
        type: 'fill-extrusion',
        source: 'paddocks',
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': 6,
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.35,
        },
      });
      map.addLayer({
        id: 'paddocks-selected',
        type: 'line',
        source: 'paddocks',
        filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': '#ffffff', 'line-width': 6 },
      });
      map.addLayer({
        id: 'paddocks-line',
        type: 'line',
        source: 'paddocks',
        paint: { 'line-color': ['get', 'color'], 'line-width': 3 },
      });

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      map.on('mousemove', 'paddocks-fill', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        map.getCanvas().style.cursor = 'pointer';
        const pr = f.properties as Record<string, string | number>;
        const el = document.createElement('div');
        el.style.fontSize = '12px';
        const t = document.createElement('strong');
        t.textContent = String(pr.name);
        const d = document.createElement('div');
        d.textContent = `${STATUS_LABELS[String(pr.status)] ?? pr.status} · ${
          Number(pr.area) ? `${formatNumber(Number(pr.area), 2)} ha` : 's/área'
        }${pr.forage ? ` · ${pr.forage}` : ''}`;
        el.append(t, d);
        popup.setLngLat(e.lngLat).setDOMContent(el).addTo(map);
      });
      map.on('click', 'paddocks-fill', (e) => {
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) onSelectRef.current?.(id);
      });
      map.on('mouseleave', 'paddocks-fill', () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      });
    }

    // Encuadrar todos los potreros (si no hay uno seleccionado).
    if (features.length && !selectedId) {
      const b = new maplibregl.LngLatBounds();
      features.forEach((f) => f.geometry.coordinates[0]!.forEach(([x, y]) => b.extend([x!, y!])));
      map.fitBounds(b, { padding: 60, pitch: 62, bearing: -20, duration: 1200, maxZoom: 17 });
    }

    let marker: maplibregl.Marker | undefined;
    if (farmPoint) {
      const el = document.createElement('div');
      el.style.cssText =
        'background:#166534;color:#fff;border:2px solid #fff;border-radius:9999px;padding:2px 8px;font:600 11px sans-serif;box-shadow:0 1px 4px #0006';
      el.textContent = `${farmName}${temperature != null ? ` · ${formatNumber(temperature, 1)}°C` : ''}`;
      marker = new maplibregl.Marker({ element: el }).setLngLat([farmPoint[1], farmPoint[0]]).addTo(map);
    }
    return () => {
      marker?.remove();
    };
  }, [paddocks, ready, farmName, farmPoint, temperature]);

  // Potrero seleccionado: resaltar y acercar la cámara a su polígono.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer('paddocks-selected')) return;
    map.setFilter('paddocks-selected', ['==', ['get', 'id'], selectedId ?? '']);
    const p = paddocks.find((x) => x.id === selectedId);
    if (p?.geometry) {
      const b = new maplibregl.LngLatBounds();
      p.geometry.coordinates[0]!.forEach(([x, y]) => b.extend([x!, y!]));
      map.fitBounds(b, { padding: 80, pitch: 65, duration: 1500, maxZoom: 18 });
    }
  }, [selectedId, paddocks, ready]);

  return (
    <div className="relative h-full w-full">
      <div ref={box} className="h-full w-full" />
      <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg bg-background/90 px-3 py-2 text-xs shadow">
        <Mountain className="h-4 w-4 text-emerald-600" />
        <label className="flex items-center gap-2">
          Relieve
          <input
            type="range"
            min={1}
            max={3}
            step={0.25}
            value={exaggeration}
            onChange={(e) => setExaggeration(Number(e.target.value))}
          />
          ×{exaggeration}
        </label>
        <button
          type="button"
          className="ml-1 flex items-center gap-1 rounded border border-border px-1.5 py-0.5 hover:bg-muted"
          onClick={() => mapRef.current?.easeTo({ pitch: 62, bearing: -20, duration: 800 })}
        >
          <Compass className="h-3.5 w-3.5" />
          Reiniciar
        </button>
      </div>
    </div>
  );
}
