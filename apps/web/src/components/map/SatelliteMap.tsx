import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * Mapa satelital de la finca: imagen Esri World Imagery + rótulos, relieve
 * real (teselas Terrarium de AWS) para la vista 3D, y los potreros como
 * polígonos. Sin claves de API: las tres fuentes son públicas.
 */

export interface MapPaddock {
  id: string;
  name: string;
  status: string;
  /** Anillo exterior en [lng, lat]. */
  ring: number[][];
  subtitle: string;
}

export interface SatelliteMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetNorth: () => void;
  fitAll: () => void;
  flyToPaddock: (id: string) => void;
  setPitch3D: (on: boolean) => void;
}

interface Props {
  center: [number, number]; // [lat, lng]
  paddocks: MapPaddock[];
  selectedId: string | null;
  draft: Array<[number, number]>; // [lat, lng]
  drawing: boolean;
  farmPoint: [number, number] | null; // [lat, lng]
  /** Lindero de la finca, anillo [lng, lat]. Lo de afuera se oscurece. */
  boundary?: number[][] | null;
  onSelect: (id: string | null) => void;
  /** Se arrastró, insertó o borró una esquina del borrador (lista completa nueva). */
  onDraftChange?: (pts: Array<[number, number]>) => void;
  onMapClick: (lat: number, lng: number) => void;
  /** Píxeles a reservar a la derecha (la ficha flotante) al encuadrar. */
  rightInset?: number;
  /** Centro [lat, lng] al terminar cada movimiento (para el mini mapa). */
  onMoveEnd?: (center: [number, number]) => void;
}

export const STATUS_COLORS: Record<string, string> = {
  AVAILABLE: '#22c55e',
  OCCUPIED: '#f97316',
  RESTING: '#eab308',
  CLOSED: '#94a3b8',
};

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const satelliteStyle = (withLabels = true): StyleSpecification => ({
  version: 8,
  sources: {
    satellite: {
      type: 'raster',
      tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
    },
    labels: {
      type: 'raster',
      tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
    },
    dem: {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 15,
      encoding: 'terrarium',
      attribution: 'Relieve © Mapzen, AWS',
    },
    // Fuente aparte para el 3D: compartirla con el sombreado degrada ambos.
    'dem-3d': {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 15,
      encoding: 'terrarium',
    },
  },
  layers: [
    { id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-saturation': 0.12, 'raster-contrast': 0.06 } },
    // Sombreado del relieve: realza lomas y cañadas aun en 2D.
    {
      id: 'hillshade',
      type: 'hillshade',
      source: 'dem',
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': 'rgba(0,0,0,0.45)', 'hillshade-highlight-color': 'rgba(255,255,255,0.12)' },
    },
    ...(withLabels
      ? [{ id: 'labels', type: 'raster' as const, source: 'labels', paint: { 'raster-opacity': 0.85 } }]
      : []),
  ],
  sky: {
    'sky-color': '#9cc6ee',
    'horizon-color': '#dbe9f5',
    'fog-color': '#dbe9f5',
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.4,
  },
});

/** Trama de puntos blancos para el potrero seleccionado (como hileras de cultivo). */
function dotPattern(): ImageData {
  const size = 14;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 1.3, 0, Math.PI * 2);
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

function ringBounds(rings: number[][][]): LngLatBoundsLike | null {
  const pts = rings.flat();
  if (!pts.length) return null;
  const b = new maplibregl.LngLatBounds(pts[0] as [number, number], pts[0] as [number, number]);
  pts.forEach((p) => b.extend(p as [number, number]));
  return b;
}

function centroid(ring: number[][]): [number, number] {
  const pts = ring.slice(0, -1).length ? ring.slice(0, -1) : ring;
  const lng = pts.reduce((s, p) => s + p[0]!, 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1]!, 0) / pts.length;
  return [lng, lat];
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Pinta el borrador: polígono (o línea), esquinas y puntos medios de cada lado. */
function renderDraft(map: maplibregl.Map, draft: Array<[number, number]>) {
  const pts = draft.map(([lat, lng]) => [lng, lat] as [number, number]);
  const closed = pts.length >= 3;
  const features: GeoJSON.Feature[] = [];
  if (closed) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]!]] } });
  else if (pts.length === 2) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
  const sides = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < sides; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    features.push({
      type: 'Feature',
      properties: { kind: 'mid', i },
      geometry: { type: 'Point', coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] },
    });
  }
  pts.forEach((c, i) =>
    features.push({ type: 'Feature', properties: { kind: 'vertex', i, first: i === 0 }, geometry: { type: 'Point', coordinates: c } }),
  );
  (map.getSource('draft') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
}

export const SatelliteMap = forwardRef<SatelliteMapHandle, Props>(function SatelliteMap(
  { center, paddocks, selectedId, draft, drawing, farmPoint, boundary = null, onSelect, onMapClick, rightInset = 0, onMoveEnd, onDraftChange },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const farmMarkerRef = useRef<maplibregl.Marker | null>(null);
  const readyRef = useRef(false);
  // Los manejadores del mapa se registran una vez; leen siempre lo último por ref.
  const live = useRef({ drawing, onSelect, onMapClick, paddocks, rightInset, onMoveEnd, onDraftChange, draft, boundary });
  live.current = { drawing, onSelect, onMapClick, paddocks, rightInset, onMoveEnd, onDraftChange, draft, boundary };
  const fittedRef = useRef(false);

  const padding = (inset = live.current.rightInset) => {
    const el = containerRef.current;
    // En el celular la ficha sale abajo (hoja), no a la derecha.
    if (el && el.clientWidth < 640) return { top: 70, left: 30, right: 30, bottom: 40 + (inset ? el.clientHeight * 0.55 : 0) };
    return { top: 90, bottom: 90, left: 90, right: 90 + inset };
  };

  const fitAll = (animate = true) => {
    const map = mapRef.current;
    const rings = live.current.paddocks.map((p) => p.ring);
    if (live.current.boundary) rings.push(live.current.boundary);
    const b = ringBounds(rings);
    if (map && b) map.fitBounds(b, { padding: padding(), duration: animate ? 900 : 0, maxZoom: 17 });
  };

  useImperativeHandle(ref, () => ({
    zoomIn: () => mapRef.current?.zoomIn(),
    zoomOut: () => mapRef.current?.zoomOut(),
    resetNorth: () => mapRef.current?.easeTo({ bearing: 0, pitch: mapRef.current.getPitch() }),
    fitAll: () => fitAll(),
    flyToPaddock: (id) => {
      const p = live.current.paddocks.find((x) => x.id === id);
      const b = p && ringBounds([p.ring]);
      // Al enfocar un potrero siempre se abre su ficha: se reserva su ancho ya,
      // sin esperar a que el padre vuelva a renderizar con el nuevo inset.
      if (b) mapRef.current?.fitBounds(b, { padding: padding(330), maxZoom: 16.5, duration: 900 });
    },
    setPitch3D: (on) => {
      const map = mapRef.current;
      if (!map) return;
      if (on) {
        map.setTerrain({ source: 'dem-3d', exaggeration: 1.6 });
        map.easeTo({ pitch: 62, bearing: map.getBearing() || -20, duration: 1000 });
      } else {
        map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
        map.once('moveend', () => map.setTerrain(null));
      }
    },
  }));

  // Crear el mapa una sola vez.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: satelliteStyle(),
      center: [center[1], center[0]],
      zoom: 15,
      maxPitch: 75,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 140, unit: 'metric' }), 'bottom-left');

    map.on('moveend', () => {
      const c = map.getCenter();
      live.current.onMoveEnd?.([c.lat, c.lng]);
    });

    // Una tesela caída no debe tumbar el mapa; se deja registro en consola.
    map.on('error', (e) => console.warn('[mapa]', e.error?.message ?? e));
    if (import.meta.env.DEV) (window as unknown as { __agroMap: maplibregl.Map }).__agroMap = map;

    // `style.load` y no `load`: este último espera a que bajen TODAS las teselas
    // y con una red lenta del campo los potreros tardarían en aparecer.
    map.on('style.load', () => {
      map.addImage('dots', dotPattern(), { pixelRatio: 2 });
      map.addSource('paddocks', { type: 'geojson', data: EMPTY, promoteId: 'id' });
      map.addSource('draft', { type: 'geojson', data: EMPTY });
      map.addSource('boundary', { type: 'geojson', data: EMPTY });

      // Lindero: todo lo de afuera se apaga y la finca queda «iluminada».
      map.addLayer({
        id: 'boundary-mask',
        type: 'fill',
        source: 'boundary',
        filter: ['==', ['get', 'kind'], 'mask'],
        paint: { 'fill-color': '#0b1a10', 'fill-opacity': 0.55 },
      });
      map.addLayer({
        id: 'boundary-casing',
        type: 'line',
        source: 'boundary',
        filter: ['==', ['get', 'kind'], 'line'],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 6, 'line-opacity': 0.35, 'line-blur': 2 },
      });
      map.addLayer({
        id: 'boundary-line',
        type: 'line',
        source: 'boundary',
        filter: ['==', ['get', 'kind'], 'line'],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': '#fef3c7', 'line-width': 2.5 },
      });

      map.addLayer({
        id: 'paddock-fill',
        type: 'fill',
        source: 'paddocks',
        paint: {
          'fill-color': ['case', ['boolean', ['get', 'selected'], false], '#4ade80', ['get', 'color']],
          'fill-opacity': [
            'case',
            ['boolean', ['get', 'selected'], false], 0.62,
            ['boolean', ['feature-state', 'hover'], false], 0.45,
            0.3,
          ],
        },
      });
      map.addLayer({
        id: 'paddock-dots',
        type: 'fill',
        source: 'paddocks',
        filter: ['==', ['get', 'selected'], true],
        paint: { 'fill-pattern': 'dots' },
      });
      map.addLayer({
        id: 'paddock-line',
        type: 'line',
        source: 'paddocks',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['boolean', ['get', 'selected'], false], '#ffffff', ['get', 'color']],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 3, 1.8],
        },
      });
      map.addLayer({
        id: 'draft-fill',
        type: 'fill',
        source: 'draft',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#a78bfa', 'fill-opacity': 0.25 },
      });
      map.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'draft',
        filter: ['!=', ['geometry-type'], 'Point'],
        paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [2, 1.5] },
      });
      // Punto medio de cada lado: arrastrarlo crea una esquina nueva.
      map.addLayer({
        id: 'draft-mid',
        type: 'circle',
        source: 'draft',
        filter: ['==', ['get', 'kind'], 'mid'],
        paint: { 'circle-radius': 4.5, 'circle-color': '#ffffff', 'circle-opacity': 0.75, 'circle-stroke-color': '#7c3aed', 'circle-stroke-width': 1.5 },
      });
      map.addLayer({
        id: 'draft-pts',
        type: 'circle',
        source: 'draft',
        filter: ['==', ['get', 'kind'], 'vertex'],
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'first'], false], 8, 7],
          'circle-color': '#ffffff',
          'circle-stroke-color': '#7c3aed',
          'circle-stroke-width': 3,
        },
      });

      // ── Arrastre de esquinas ──────────────────────────────────────────
      // Durante el arrastre se repinta la fuente directamente (sin React);
      // al soltar se avisa al padre una sola vez, que es lo que va al deshacer.
      let drag: { pts: Array<[number, number]>; i: number } | null = null;
      let justDragged = false;
      const HANDLES = ['draft-pts', 'draft-mid'];

      const startDrag = (e: maplibregl.MapLayerMouseEvent | maplibregl.MapLayerTouchEvent) => {
        if (!live.current.drawing) return;
        if ('touches' in e.originalEvent && e.originalEvent.touches.length > 1) return;
        const f = e.features?.[0];
        if (!f) return;
        e.preventDefault();
        const pts = [...live.current.draft];
        let i = Number(f.properties.i);
        if (f.properties.kind === 'mid') {
          i += 1;
          pts.splice(i, 0, [e.lngLat.lat, e.lngLat.lng]);
        }
        drag = { pts, i };
        map.dragPan.disable();
        map.getCanvas().style.cursor = 'grabbing';
      };
      const moveDrag = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
        if (!drag) return;
        drag.pts[drag.i] = [e.lngLat.lat, e.lngLat.lng];
        renderDraft(map, drag.pts);
      };
      const endDrag = () => {
        if (!drag) return;
        const pts = drag.pts;
        drag = null;
        justDragged = true;
        setTimeout(() => (justDragged = false), 0);
        map.dragPan.enable();
        map.getCanvas().style.cursor = 'crosshair';
        live.current.onDraftChange?.(pts);
      };
      const removeVertex = (e: maplibregl.MapLayerMouseEvent) => {
        if (!live.current.drawing) return;
        e.preventDefault(); // sin zoom del doble clic
        const i = Number(e.features?.[0]?.properties.i);
        const pts = live.current.draft;
        if (pts.length <= 3 || Number.isNaN(i)) return;
        live.current.onDraftChange?.(pts.filter((_, k) => k !== i));
      };
      for (const layer of HANDLES) {
        map.on('mousedown', layer, startDrag);
        map.on('touchstart', layer, startDrag);
        map.on('mouseenter', layer, () => live.current.drawing && !drag && (map.getCanvas().style.cursor = 'grab'));
        map.on('mouseleave', layer, () => live.current.drawing && !drag && (map.getCanvas().style.cursor = 'crosshair'));
      }
      map.on('dblclick', 'draft-pts', removeVertex);
      map.on('contextmenu', 'draft-pts', removeVertex);
      map.on('mousemove', moveDrag);
      map.on('touchmove', moveDrag);
      map.on('mouseup', endDrag);
      map.on('touchend', endDrag);

      let hovered: string | number | undefined;
      map.on('mousemove', 'paddock-fill', (e) => {
        if (live.current.drawing) return;
        map.getCanvas().style.cursor = 'pointer';
        const id = e.features?.[0]?.id;
        if (hovered !== undefined) map.setFeatureState({ source: 'paddocks', id: hovered }, { hover: false });
        hovered = id;
        if (id !== undefined) map.setFeatureState({ source: 'paddocks', id }, { hover: true });
      });
      map.on('mouseleave', 'paddock-fill', () => {
        if (!live.current.drawing) map.getCanvas().style.cursor = '';
        if (hovered !== undefined) map.setFeatureState({ source: 'paddocks', id: hovered }, { hover: false });
        hovered = undefined;
      });
      map.on('click', (e) => {
        if (live.current.drawing) {
          // Un clic sobre un punto (o el que cierra un arrastre) no agrega esquina.
          if (justDragged || map.queryRenderedFeatures(e.point, { layers: HANDLES }).length) return;
          live.current.onMapClick(e.lngLat.lat, e.lngLat.lng);
          return;
        }
        const f = map.queryRenderedFeatures(e.point, { layers: ['paddock-fill'] })[0];
        if (f) live.current.onSelect(String(f.properties.id));
        else live.current.onMapClick(e.lngLat.lat, e.lngLat.lng);
      });

      readyRef.current = true;
      map.fire('agro:ready');
    });

    return () => {
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Potreros → fuente GeoJSON + rótulos HTML en el centroide.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const fc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: paddocks.map((p) => ({
          type: 'Feature',
          id: p.id,
          properties: { id: p.id, color: STATUS_COLORS[p.status] ?? '#22c55e', selected: p.id === selectedId },
          geometry: { type: 'Polygon', coordinates: [p.ring] },
        })),
      };
      (map.getSource('paddocks') as GeoJSONSource | undefined)?.setData(fc);

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = paddocks.map((p) => {
        const el = document.createElement('div');
        el.className = 'agro-paddock-label' + (p.id === selectedId ? ' is-selected' : '');
        el.innerHTML =
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.2" fill="currentColor"/></svg>' +
          `<strong></strong><span></span>`;
        el.querySelector('strong')!.textContent = p.name;
        el.querySelector('span')!.textContent = p.subtitle;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (!live.current.drawing) live.current.onSelect(p.id);
        });
        return new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(centroid(p.ring)).addTo(map);
      });

      if (!fittedRef.current && (paddocks.length || live.current.boundary)) {
        fittedRef.current = true;
        fitAll(false);
      }
    };
    if (readyRef.current) apply();
    else map.once('agro:ready', apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paddocks, selectedId]);

  // Lindero de la finca + máscara del exterior.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const src = map.getSource('boundary') as GeoJSONSource | undefined;
      if (!boundary || boundary.length < 4) return src?.setData(EMPTY);
      const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
      src?.setData({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { kind: 'mask' }, geometry: { type: 'Polygon', coordinates: [world, boundary] } },
          { type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString', coordinates: boundary } },
        ],
      });
      if (!fittedRef.current) {
        fittedRef.current = true;
        fitAll(false);
      }
    };
    if (readyRef.current) apply();
    else map.once('agro:ready', apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundary]);

  // Borrador de polígono mientras se dibuja.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      renderDraft(map, draft);
      map.getCanvas().style.cursor = drawing ? 'crosshair' : '';
      // El doble clic borra esquinas mientras se edita; fuera de eso, hace zoom.
      if (drawing) map.doubleClickZoom.disable();
      else map.doubleClickZoom.enable();
    };
    if (readyRef.current) apply();
    else map.once('agro:ready', apply);
  }, [draft, drawing]);

  // Punto de la finca (casa).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    farmMarkerRef.current?.remove();
    farmMarkerRef.current = null;
    if (farmPoint) {
      const el = document.createElement('div');
      el.className = 'agro-farm-pin';
      farmMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([farmPoint[1], farmPoint[0]]).addTo(map);
    }
  }, [farmPoint]);

  // Sin potreros: centrar en la finca cuando llegue.
  useEffect(() => {
    if (!paddocks.length) mapRef.current?.jumpTo({ center: [center[1], center[0]], zoom: farmPoint ? 15 : 6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0], center[1]]);

  return <div ref={containerRef} className="agro-map h-full w-full" />;
});

/** Mini mapa de ubicación (abajo a la izquierda), sincronizado con el principal. */
export function MiniMap({ center }: { center: [number, number] }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const map = new maplibregl.Map({
      container: ref.current,
      style: satelliteStyle(false),
      center: [center[1], center[0]],
      zoom: 11,
      interactive: false,
      attributionControl: false,
    });
    mapRef.current = map;
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    mapRef.current?.jumpTo({ center: [center[1], center[0]] });
  }, [center]);
  return <div ref={ref} className="h-full w-full" />;
}
