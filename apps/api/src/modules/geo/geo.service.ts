import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

type Position = [number, number]; // [lng, lat]

interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: Position[][]; // anillo exterior + huecos
}

const EARTH_RADIUS_M = 6378137;
const toRad = (deg: number) => (deg * Math.PI) / 180;

@Injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Área geodésica de un anillo de coordenadas [lng,lat] en m² (esfera). */
  private ringAreaSqMeters(ring: Position[]): number {
    const n = ring.length;
    if (n < 3) return 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const [lng1, lat1] = ring[i]!;
      const [lng2, lat2] = ring[(i + 1) % n]!;
      total += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
    }
    return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
  }

  /** Centroide planar del anillo exterior (suficiente a escala de finca). */
  private centroid(ring: Position[]): { lat: number; lng: number } | null {
    const n = ring.length;
    if (n < 3) return null;
    let area = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = ring[i]!;
      const [x2, y2] = ring[(i + 1) % n]!;
      const cross = x1 * y2 - x2 * y1;
      area += cross;
      cx += (x1 + x2) * cross;
      cy += (y1 + y2) * cross;
    }
    area /= 2;
    if (Math.abs(area) < 1e-12) {
      // anillo degenerado: promedio simple de vértices
      const avg = ring.reduce((acc, [x, y]) => ({ x: acc.x + x, y: acc.y + y }), { x: 0, y: 0 });
      return { lng: avg.x / n, lat: avg.y / n };
    }
    cx /= 6 * area;
    cy /= 6 * area;
    return { lng: cx, lat: cy };
  }

  private validatePolygon(geometry: unknown): GeoJsonPolygon {
    const g = geometry as GeoJsonPolygon;
    if (!g || g.type !== 'Polygon' || !Array.isArray(g.coordinates) || g.coordinates.length === 0) {
      throw new BadRequestException('geometry debe ser un GeoJSON Polygon válido');
    }
    const ring = g.coordinates[0];
    if (!Array.isArray(ring) || ring.length < 4) {
      throw new BadRequestException('El polígono debe tener al menos 3 vértices (anillo cerrado)');
    }
    for (const pt of ring) {
      if (!Array.isArray(pt) || pt.length < 2 || typeof pt[0] !== 'number' || typeof pt[1] !== 'number') {
        throw new BadRequestException('Coordenadas inválidas; se espera [lng, lat]');
      }
      if (pt[0] < -180 || pt[0] > 180 || pt[1] < -90 || pt[1] > 90) {
        throw new BadRequestException('Coordenadas fuera de rango');
      }
    }
    return g;
  }

  async setPaddockGeometry(organizationId: string, paddockId: string, geometry: unknown) {
    const paddock = await this.prisma.paddock.findFirst({ where: { id: paddockId, organizationId } });
    if (!paddock) throw new NotFoundException('Potrero no encontrado');

    const polygon = this.validatePolygon(geometry);
    const ring = polygon.coordinates[0]!;
    const areaHa = this.ringAreaSqMeters(ring) / 10_000;
    const c = this.centroid(ring);

    return this.prisma.paddock.update({
      where: { id: paddockId },
      data: {
        geometry: polygon as any,
        areaHa: +areaHa.toFixed(4),
        centroidLat: c ? +c.lat.toFixed(7) : null,
        centroidLng: c ? +c.lng.toFixed(7) : null,
      },
    });
  }

  async clearPaddockGeometry(organizationId: string, paddockId: string) {
    const paddock = await this.prisma.paddock.findFirst({ where: { id: paddockId, organizationId } });
    if (!paddock) throw new NotFoundException('Potrero no encontrado');
    return this.prisma.paddock.update({
      where: { id: paddockId },
      data: { geometry: undefined, areaHa: null, centroidLat: null, centroidLng: null },
    });
  }

  async setFarmLocation(organizationId: string, farmId: string, latitude: number, longitude: number) {
    const farm = await this.prisma.farm.findFirst({ where: { id: farmId, organizationId } });
    if (!farm) throw new NotFoundException('Finca no encontrada');
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new BadRequestException('Coordenadas fuera de rango');
    }
    return this.prisma.farm.update({
      where: { id: farmId },
      data: { latitude, longitude },
    });
  }

  /** Potreros con geometría + centro del mapa para una finca. */
  async farmMap(organizationId: string, farmId: string) {
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId, organizationId },
      select: { id: true, name: true, latitude: true, longitude: true, hectares: true },
    });
    if (!farm) throw new NotFoundException('Finca no encontrada');

    const paddocks = await this.prisma.paddock.findMany({
      where: { organizationId, farmId, isActive: true },
      select: {
        id: true,
        name: true,
        status: true,
        mainForage: true,
        hectares: true,
        areaHa: true,
        geometry: true,
        centroidLat: true,
        centroidLng: true,
      },
      orderBy: { name: 'asc' },
    });

    // Centro del mapa: coords de finca, o centroide promedio de potreros, o default Colombia
    let center: { lat: number; lng: number };
    if (farm.latitude && farm.longitude) {
      center = { lat: Number(farm.latitude), lng: Number(farm.longitude) };
    } else {
      const withCentroid = paddocks.filter((p) => p.centroidLat && p.centroidLng);
      if (withCentroid.length) {
        center = {
          lat: withCentroid.reduce((s, p) => s + Number(p.centroidLat), 0) / withCentroid.length,
          lng: withCentroid.reduce((s, p) => s + Number(p.centroidLng), 0) / withCentroid.length,
        };
      } else {
        center = { lat: 4.5709, lng: -74.2973 }; // centro de Colombia
      }
    }

    return {
      farm: {
        id: farm.id,
        name: farm.name,
        latitude: farm.latitude ? Number(farm.latitude) : null,
        longitude: farm.longitude ? Number(farm.longitude) : null,
        hectares: farm.hectares ? Number(farm.hectares) : null,
      },
      center,
      paddocks: paddocks.map((p) => ({
        ...p,
        hectares: p.hectares ? Number(p.hectares) : null,
        areaHa: p.areaHa ? Number(p.areaHa) : null,
        centroidLat: p.centroidLat ? Number(p.centroidLat) : null,
        centroidLng: p.centroidLng ? Number(p.centroidLng) : null,
      })),
    };
  }

  // ─── Clima Open-Meteo (card 80) ────────────────────────────────────────────

  async weather(organizationId: string, farmId: string) {
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId, organizationId },
      select: { id: true, name: true, latitude: true, longitude: true },
    });
    if (!farm) throw new NotFoundException('Finca no encontrada');
    if (!farm.latitude || !farm.longitude) {
      throw new BadRequestException('La finca no tiene coordenadas. Ubícala en el mapa primero.');
    }

    const lat = Number(farm.latitude);
    const lng = Number(farm.longitude);
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code` +
      `&timezone=auto&forecast_days=7`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new BadRequestException(`Open-Meteo respondió ${res.status}`);
    }
    const data = (await res.json()) as any;

    return {
      farmId: farm.id,
      farmName: farm.name,
      latitude: lat,
      longitude: lng,
      current: data.current ?? null,
      currentUnits: data.current_units ?? null,
      daily: data.daily ?? null,
      dailyUnits: data.daily_units ?? null,
    };
  }
}
