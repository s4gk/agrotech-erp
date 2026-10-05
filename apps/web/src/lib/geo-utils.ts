/**
 * Geometría plana a escala de finca (unos km): suficiente para saber si un
 * potrero se sale del lindero o se monta sobre otro. Anillos en [lng, lat],
 * abiertos o cerrados (el punto repetido del cierre no estorba).
 */
type Pt = number[];

/** Área en hectáreas de un anillo [lng, lat]; misma fórmula esférica que geo.service. */
export function ringAreaHa(ring: Pt[]): number {
  const R = 6_378_137;
  const rad = (d: number) => (d * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lng1, lat1] = ring[i]!;
    const [lng2, lat2] = ring[(i + 1) % ring.length]!;
    total += rad(lng2! - lng1!) * (2 + Math.sin(rad(lat1!)) + Math.sin(rad(lat2!)));
  }
  return Math.abs((total * R * R) / 2) / 10_000;
}

export function pointInRing([x, y]: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi! > y! !== yj! > y! && x! < ((xj! - xi!) * (y! - yi!)) / (yj! - yi!) + xi!) inside = !inside;
  }
  return inside;
}

function cross(o: Pt, a: Pt, b: Pt) {
  return (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
}

/** Cruce propio de dos segmentos (tocarse en un extremo no cuenta). */
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function edgesCross(r1: Pt[], r2: Pt[]): boolean {
  for (let i = 0; i < r1.length; i++) {
    const a = r1[i]!;
    const b = r1[(i + 1) % r1.length]!;
    for (let j = 0; j < r2.length; j++) {
      if (segmentsCross(a, b, r2[j]!, r2[(j + 1) % r2.length]!)) return true;
    }
  }
  return false;
}

/** ¿El anillo `inner` queda entero dentro de `outer`? */
export function ringInside(inner: Pt[], outer: Pt[]): boolean {
  return inner.every((p) => pointInRing(p, outer)) && !edgesCross(inner, outer);
}

/** ¿Los dos anillos se montan (comparten área)? Compartir un lindero no cuenta. */
export function ringsOverlap(r1: Pt[], r2: Pt[]): boolean {
  if (edgesCross(r1, r2)) return true;
  // Uno dentro del otro sin cruzarse: se prueba con el centro, que no cae
  // sobre un lindero compartido como sí puede pasar con un vértice.
  const center = (r: Pt[]) => [r.reduce((s, p) => s + p[0]!, 0) / r.length, r.reduce((s, p) => s + p[1]!, 0) / r.length];
  return pointInRing(center(r1), r2) || pointInRing(center(r2), r1);
}
