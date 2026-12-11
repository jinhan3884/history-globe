/**
 * Ring topology validity checks (Remediation Gate R2 / Polygon Defects Gate P2).
 *
 * Stronger-than-heuristic classification for the polygon warnings:
 *   - proper ring self-crossing via a uniform hash grid (O(n·k), not O(n²)),
 *   - vertex lying on a non-adjacent edge (self-touch through an edge),
 *   - ring revisiting one of its own vertices (self-touch at a vertex),
 *   - duplicate consecutive vertices,
 *   - degenerate rings (< 3 distinct positions).
 *
 * Duplicate consecutive vertices are reported separately (benign quirk) and
 * excluded from the defect tests — they cannot cross anything and their
 * neighbouring segments touch by construction.
 *
 * Pure geometry — no dataset access, no mutation.
 */

/** Exact defect kind, exported for Gate P2 classification. */
export type RingDefectKind = 'CROSSING_SEGMENTS' | 'SELF_TOUCH';

export interface RingTopology {
  selfIntersects: boolean;
  /** `CROSSING_SEGMENTS` (proper crossing) or `SELF_TOUCH` (vertex-on-edge / vertex revisit). */
  defectKind: RingDefectKind | null;
  /** Crossing coordinate of the first detected defect. */
  intersectionAt: [number, number] | null;
  duplicateConsecutiveVertices: number;
  distinctVertexCount: number;
  degenerate: boolean;
}

const EPS = 1e-12;

function pointsEqual(a: number[], b: number[]): boolean {
  return Math.abs(a[0]! - b[0]!) < EPS && Math.abs(a[1]! - b[1]!) < EPS;
}

/** Strict orientation sign of the turn a→b→c. */
function orientation(a: number[], b: number[], c: number[]): number {
  const cross =
    (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
  if (cross > EPS) return 1;
  if (cross < -EPS) return -1;
  return 0;
}

function pointOnSegment(p: number[], a: number[], b: number[]): boolean {
  if (orientation(a, b, p) !== 0) return false;
  return (
    p[0]! >= Math.min(a[0]!, b[0]!) - EPS &&
    p[0]! <= Math.max(a[0]!, b[0]!) + EPS &&
    p[1]! >= Math.min(a[1]!, b[1]!) - EPS &&
    p[1]! <= Math.max(a[1]!, b[1]!) + EPS
  );
}

/**
 * Defect test for two non-adjacent ring segments. Returns the defect
 * coordinate and kind, or null when the pair is clean:
 *   1. proper crossing (segments alternate sides) → CROSSING_SEGMENTS,
 *   2. a vertex of one segment lying strictly inside the other → SELF_TOUCH,
 *   3. both segments sharing an endpoint (ring revisits a vertex) → SELF_TOUCH.
 */
function segmentDefect(
  a: number[],
  b: number[],
  c: number[],
  d: number[],
): { point: [number, number]; kind: RingDefectKind } | null {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) {
    const denom =
      (b[0]! - a[0]!) * (d[1]! - c[1]!) - (b[1]! - a[1]!) * (d[0]! - c[0]!);
    if (Math.abs(denom) < EPS)
      return { point: [b[0]!, b[1]!], kind: 'CROSSING_SEGMENTS' };
    const t =
      ((c[0]! - a[0]!) * (d[1]! - c[1]!) - (c[1]! - a[1]!) * (d[0]! - c[0]!)) /
      denom;
    return {
      point: [a[0]! + t * (b[0]! - a[0]!), a[1]! + t * (b[1]! - a[1]!)],
      kind: 'CROSSING_SEGMENTS',
    };
  }
  if (o1 === 0 && pointOnSegment(c, a, b))
    return { point: [c[0]!, c[1]!], kind: 'SELF_TOUCH' };
  if (o2 === 0 && pointOnSegment(d, a, b))
    return { point: [d[0]!, d[1]!], kind: 'SELF_TOUCH' };
  if (o3 === 0 && pointOnSegment(a, c, d))
    return { point: [a[0]!, a[1]!], kind: 'SELF_TOUCH' };
  if (o4 === 0 && pointOnSegment(b, c, d))
    return { point: [b[0]!, b[1]!], kind: 'SELF_TOUCH' };
  return null;
}

export function analyzeRingTopology(ring: number[][]): RingTopology {
  const distinct = new Set<string>();
  const duplicatePoints = new Set<string>();
  let duplicateConsecutiveVertices = 0;
  const closed =
    ring.length >= 4 && pointsEqual(ring[0]!, ring[ring.length - 1]!);
  // Iterate the closed edge sequence (skip the duplicated closing vertex).
  const last = closed ? ring.length - 1 : ring.length;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < last; i += 1) {
    const p = ring[i]!;
    const key = `${p[0]},${p[1]}`;
    distinct.add(key);
    if (i > 0 && pointsEqual(ring[i - 1]!, p)) {
      duplicateConsecutiveVertices += 1;
      duplicatePoints.add(key);
    }
    if (p[0]! < minX) minX = p[0]!;
    if (p[1]! < minY) minY = p[1]!;
    if (p[0]! > maxX) maxX = p[0]!;
    if (p[1]! > maxY) maxY = p[1]!;
  }

  const result: RingTopology = {
    selfIntersects: false,
    defectKind: null,
    intersectionAt: null,
    duplicateConsecutiveVertices,
    distinctVertexCount: distinct.size,
    degenerate: distinct.size < 3,
  };
  if (result.degenerate || last < 3) return result;

  // Uniform grid over segments; a defect pair always shares the cell that
  // contains the defect coordinate, so per-cell pair tests are complete.
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const cell = Math.max(spanX, spanY) / Math.ceil(Math.sqrt(last));
  const grid = new Map<string, number[]>();
  for (let i = 0; i < last; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % last]!;
    const x0 = Math.floor((Math.min(a[0]!, b[0]!) - minX) / cell);
    const x1 = Math.floor((Math.max(a[0]!, b[0]!) - minX) / cell);
    const y0 = Math.floor((Math.min(a[1]!, b[1]!) - minY) / cell);
    const y1 = Math.floor((Math.max(a[1]!, b[1]!) - minY) / cell);
    for (let gx = x0; gx <= x1; gx += 1) {
      for (let gy = y0; gy <= y1; gy += 1) {
        const key = `${gx},${gy}`;
        const list = grid.get(key);
        if (list) list.push(i);
        else grid.set(key, [i]);
      }
    }
  }

  const adjacent = (i: number, j: number): boolean => {
    const diff = Math.abs(i - j);
    return diff === 1 || (closed && diff === last - 1);
  };

  for (const segs of grid.values()) {
    for (let s = 0; s < segs.length; s += 1) {
      for (let t = s + 1; t < segs.length; t += 1) {
        const i = segs[s]!;
        const j = segs[t]!;
        if (i === j || adjacent(i, j)) continue;
        const a = ring[i]!;
        const b = ring[(i + 1) % last]!;
        const c = ring[j]!;
        const d = ring[(j + 1) % last]!;
        // Zero-length segments (duplicate vertices) cannot cross anything;
        // a shared duplicate-vertex point is the benign quirk, not a defect.
        if (pointsEqual(a, b) || pointsEqual(c, d)) continue;
        if (
          (pointsEqual(b, c) ||
            pointsEqual(b, d) ||
            pointsEqual(a, c) ||
            pointsEqual(a, d)) &&
          (duplicatePoints.has(`${b[0]},${b[1]}`) ||
            duplicatePoints.has(`${c[0]},${c[1]}`) ||
            duplicatePoints.has(`${a[0]},${a[1]}`) ||
            duplicatePoints.has(`${d[0]},${d[1]}`))
        ) {
          continue;
        }
        const hit = segmentDefect(a, b, c, d);
        if (hit) {
          result.selfIntersects = true;
          result.defectKind = hit.kind;
          result.intersectionAt = hit.point;
          return result;
        }
      }
    }
  }
  return result;
}
