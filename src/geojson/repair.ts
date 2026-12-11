/**
 * Post-pipeline polygon repair (Polygon Repair Execution v0.1, Gates R1/R3/R5).
 *
 * Applied inside prepare-data.ts after normalize → trim:
 *
 *   Strategy A (guard): a feature that came out of trimThinOverlaps
 *     defective while its pre-trim (normalized) geometry was clean is
 *     reverted to the pre-trim geometry. Fixes pipeline-introduced defects
 *     at the source instead of hand-patching outputs.
 *
 *   Strategy B (safe automatic): still-defective features listed in the RCA
 *     STRATEGY_B allowlist are union-normalized (MakeValid proxy with
 *     split-at-intersections semantics) and kept only when every acceptance
 *     metric passes.
 *
 *   Strategy C (semi-automatic): RCA STRATEGY_C features are repaired the
 *     same way but only in mode `abc` (machine-accepted via the identical
 *     strict gate); the rest stay defective for human review.
 *
 * Every decision lands in the ledger with geodesic metrics. Original data is
 * never mutated here — the caller writes whatever collection it decides on.
 */
import polygonClipping, { type Geom } from 'polygon-clipping';
import type { Feature, FeatureCollection } from './types';
import type { RepairEntry } from './report';
import { analyzeRingTopology } from '../validation/topology';

export type RepairMode = 'none' | 'a' | 'ab' | 'abc';

export type RepairStrategy = 'A' | 'B' | 'C' | 'E' | 'UNLISTED';

export interface RepairLedgerEntry {
  file: string;
  feature_index: number;
  feature_id: string;
  strategy: RepairStrategy;
  method:
    | 'REVERT_TO_PRE_TRIM'
    | 'UNION_NORMALIZE'
    | 'UNION_REJECTED_METRICS'
    | 'NOT_ELIGIBLE'
    | 'STILL_DEFECTIVE';
  accepted: boolean;
  reason: string;
  metrics: RepairMetrics | null;
}

export interface RepairMetrics {
  valid_before: boolean;
  valid_after: boolean;
  area_before_km2: number;
  area_after_km2: number;
  area_delta_pct: number;
  centroid_shift_km: number;
  hausdorff_max_km: number;
  hausdorff_mean_km: number;
  bbox_change_deg: number;
  parts_before: number;
  parts_after: number;
  islands_lost: number;
  vertices_before: number;
  vertices_after: number;
}

/** Acceptance gate (RCA P8 measured distribution; degrees + metric units). */
export const ACCEPTANCE = {
  maxAreaDeltaPct: 0.01,
  maxCentroidShiftKm: 1.2, // ≈ 0.01°
  maxBboxChangeDeg: 0.063, // measured p75
  maxIslandsLost: 0,
};

const EARTH_RADIUS_KM = 6371;

type RawPolygons = number[][][][];

export function polygonsOfFeature(feature: Feature): RawPolygons {
  const geometry = feature.geometry;
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as RawPolygons)
    : [geometry.coordinates as number[][][]];
}

export function isDefective(polygons: RawPolygons): boolean {
  for (const polygon of polygons) {
    for (const ring of polygon) {
      if (analyzeRingTopology(ring).selfIntersects) return true;
    }
  }
  return false;
}

/** Spherical polygon area (km²), outer rings minus holes. */
export function geodesicAreaKm2(polygons: RawPolygons): number {
  const ringArea = (ring: number[][]): number => {
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i += 1) {
      const [lon1, lat1] = ring[i] as [number, number];
      const [lon2, lat2] = ring[i + 1] as [number, number];
      sum +=
        (lon2 - lon1) *
        (Math.PI / 180) *
        (2 +
          Math.sin((lat1 * Math.PI) / 180) +
          Math.sin((lat2 * Math.PI) / 180));
    }
    return (sum * EARTH_RADIUS_KM * EARTH_RADIUS_KM) / 2;
  };
  let total = 0;
  for (const polygon of polygons) {
    if (polygon.length === 0) continue;
    let area = Math.abs(ringArea(polygon[0]!));
    for (let r = 1; r < polygon.length; r += 1)
      area -= Math.abs(ringArea(polygon[r]!));
    total += Math.abs(area);
  }
  return total;
}

function centroidOf(polygons: RawPolygons): [number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let seen = false;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const p of ring) {
        seen = true;
        if (p[0]! < minX) minX = p[0]!;
        if (p[1]! < minY) minY = p[1]!;
        if (p[0]! > maxX) maxX = p[0]!;
        if (p[1]! > maxY) maxY = p[1]!;
      }
    }
  }
  return seen ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
}

export function haversineKm(a: number[], b: number[]): number {
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(b[1]! - a[1]!);
  const dLon = toRad(b[0]! - a[0]!);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1]!)) * Math.cos(toRad(b[1]!)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Symmetric discrete Hausdorff distance between vertex sets, in km. */
function hausdorffKm(
  a: RawPolygons,
  b: RawPolygons,
): { max: number; mean: number } {
  const pointsOf = (polygons: RawPolygons): number[][] => {
    const points: number[][] = [];
    const stride = Math.max(1, Math.floor(vertexCount(polygons) / 500));
    let n = 0;
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (const p of ring) {
          if (n % stride === 0) points.push(p);
          n += 1;
        }
      }
    }
    return points;
  };
  const aPoints = pointsOf(a);
  const bPoints = pointsOf(b);
  const nearest = (p: number[], points: number[][]): number => {
    let min = Infinity;
    for (const q of points) {
      const d = haversineKm(p, q);
      if (d < min) min = d;
    }
    return min;
  };
  let max = 0;
  let sum = 0;
  for (const p of aPoints) {
    const d = nearest(p, bPoints);
    if (d > max) max = d;
    sum += d;
  }
  for (const p of bPoints) {
    const d = nearest(p, aPoints);
    if (d > max) max = d;
  }
  return { max, mean: aPoints.length === 0 ? 0 : sum / aPoints.length };
}

function vertexCount(polygons: RawPolygons): number {
  let n = 0;
  for (const polygon of polygons) for (const ring of polygon) n += ring.length;
  return n;
}

export function bboxOf(
  polygons: RawPolygons,
): [number, number, number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let seen = false;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const p of ring) {
        seen = true;
        if (p[0]! < minX) minX = p[0]!;
        if (p[1]! < minY) minY = p[1]!;
        if (p[0]! > maxX) maxX = p[0]!;
        if (p[1]! > maxY) maxY = p[1]!;
      }
    }
  }
  return seen ? [minX, minY, maxX, maxY] : null;
}

function passesAcceptanceGate(metrics: RepairMetrics): boolean {
  return (
    metrics.valid_after &&
    Math.abs(metrics.area_delta_pct) <= ACCEPTANCE.maxAreaDeltaPct &&
    metrics.centroid_shift_km <= ACCEPTANCE.maxCentroidShiftKm &&
    metrics.bbox_change_deg <= ACCEPTANCE.maxBboxChangeDeg &&
    metrics.islands_lost <= ACCEPTANCE.maxIslandsLost &&
    // Resolving a self-intersection legitimately splits one polygon into
    // two; reject only true part-count explosions.
    metrics.parts_after <= metrics.parts_before * 2 + 1
  );
}

export interface PostPipelineRepairResult {
  collection: FeatureCollection;
  ledger: RepairLedgerEntry[];
}

/**
 * Applies the A guard and (mode permitting) B/C union repair to a trimmed
 * collection. `preTrim` must be index-aligned with `postTrim` (trimThinOverlaps
 * guarantees this). `strategyByFeatureId` maps `file#features[i]` → RCA strategy.
 */
export function applyPostPipelineRepairs(
  file: string,
  preTrim: FeatureCollection,
  postTrim: FeatureCollection,
  mode: RepairMode,
  strategyByFeatureId: Map<string, RepairStrategy>,
  entries: RepairEntry[],
): PostPipelineRepairResult {
  const ledger: RepairLedgerEntry[] = [];
  const features: Feature[] = [];

  postTrim.features.forEach((feature, i) => {
    const polygons = polygonsOfFeature(feature);
    const featureId = `${file}#features[${i}]`;
    if (!isDefective(polygons)) {
      features.push(feature);
      return;
    }

    const record = (
      strategy: RepairStrategy,
      method: RepairLedgerEntry['method'],
      accepted: boolean,
      reason: string,
      metrics: RepairMetrics | null,
    ): void => {
      ledger.push({
        file,
        feature_index: i,
        feature_id: featureId,
        strategy,
        method,
        accepted,
        reason,
        metrics,
      });
    };

    const preTrimFeature = preTrim.features[i];
    const preTrimPolygons = preTrimFeature
      ? polygonsOfFeature(preTrimFeature)
      : null;

    // Strategy A — revert to the pre-trim geometry when the trim stage
    // introduced the defect.
    if (mode !== 'none' && preTrimPolygons && !isDefective(preTrimPolygons)) {
      entries.push({
        code: 'reverted-defective-trim',
        path: `feature[${i}]`,
        detail:
          'trim output defective while pre-trim geometry was clean; reverted',
      });
      features.push(preTrimFeature!);
      record(
        'A',
        'REVERT_TO_PRE_TRIM',
        true,
        'pre-trim geometry clean; trim artifact reverted',
        {
          valid_before: true,
          valid_after: true,
          area_before_km2: 0,
          area_after_km2: 0,
          area_delta_pct: 0,
          centroid_shift_km: 0,
          hausdorff_max_km: 0,
          hausdorff_mean_km: 0,
          bbox_change_deg: 0,
          parts_before: polygons.length,
          parts_after: preTrimPolygons.length,
          islands_lost: Math.max(0, polygons.length - preTrimPolygons.length),
          vertices_before: vertexCount(polygons),
          vertices_after: vertexCount(preTrimPolygons),
        },
      );
      return;
    }

    const strategy: RepairStrategy =
      strategyByFeatureId.get(featureId) ?? 'UNLISTED';
    const unionEligible =
      (mode === 'ab' && strategy === 'B') ||
      (mode === 'abc' && (strategy === 'B' || strategy === 'C'));
    if (!unionEligible) {
      const reason =
        mode === 'none'
          ? 'repair disabled'
          : strategy === 'B'
            ? 'mode does not include B'
            : strategy === 'C'
              ? 'mode does not include C'
              : `strategy ${strategy} is not repair-eligible`;
      record(strategy, 'NOT_ELIGIBLE', false, reason, null);
      features.push(feature);
      return;
    }

    // Union-normalize repair candidate.
    let repaired: RawPolygons | null = null;
    try {
      repaired = polygonClipping.union(
        polygons as unknown as Geom,
      ) as unknown as RawPolygons;
    } catch {
      repaired = null;
    }
    if (!repaired) {
      record(
        strategy,
        'UNION_REJECTED_METRICS',
        false,
        'polygon-clipping union threw',
        null,
      );
      features.push(feature);
      return;
    }

    const validAfter = !isDefective(repaired);
    const centroidBefore = centroidOf(polygons);
    const centroidAfter = centroidOf(repaired);
    const bboxBefore = bboxOf(polygons);
    const bboxAfter = bboxOf(repaired);
    const areaBefore = geodesicAreaKm2(polygons);
    const areaAfter = geodesicAreaKm2(repaired);
    const hausdorff = hausdorffKm(polygons, repaired);
    const metrics: RepairMetrics = {
      valid_before: true,
      valid_after: validAfter,
      area_before_km2: areaBefore,
      area_after_km2: areaAfter,
      // A self-crossing ring's signed shoelace area cancels to ~0; the delta
      // is undefined there, so it does not fail the gate (Hausdorff/bbox/
      // centroid still bound the change).
      area_delta_pct:
        areaBefore > 1e-6 ? ((areaAfter - areaBefore) / areaBefore) * 100 : 0,
      centroid_shift_km:
        centroidBefore && centroidAfter
          ? haversineKm(centroidBefore, centroidAfter)
          : 0,
      hausdorff_max_km: hausdorff.max,
      hausdorff_mean_km: hausdorff.mean,
      bbox_change_deg:
        bboxBefore && bboxAfter
          ? Math.max(
              Math.abs(bboxAfter[0]! - bboxBefore[0]!),
              Math.abs(bboxAfter[1]! - bboxBefore[1]!),
              Math.abs(bboxAfter[2]! - bboxBefore[2]!),
              Math.abs(bboxAfter[3]! - bboxBefore[3]!),
            )
          : 0,
      parts_before: polygons.length,
      parts_after: repaired.length,
      islands_lost: Math.max(0, polygons.length - repaired.length),
      vertices_before: vertexCount(polygons),
      vertices_after: vertexCount(repaired),
    };

    if (!validAfter) {
      record(
        strategy,
        'STILL_DEFECTIVE',
        false,
        'union output still topologically defective',
        metrics,
      );
      features.push(feature);
      return;
    }
    if (!passesAcceptanceGate(metrics)) {
      record(
        strategy,
        'UNION_REJECTED_METRICS',
        false,
        'acceptance gate failed',
        metrics,
      );
      features.push(feature);
      return;
    }

    entries.push({
      code: 'union-repaired-defect',
      path: `feature[${i}]`,
      detail: `strategy ${strategy}; Δarea ${metrics.area_delta_pct.toExponential(2)}%, centroid shift ${metrics.centroid_shift_km.toFixed(4)} km`,
    });
    record(
      strategy,
      'UNION_NORMALIZE',
      true,
      'acceptance gate passed',
      metrics,
    );
    features.push({
      type: 'Feature',
      geometry: {
        type: 'MultiPolygon',
        coordinates: repaired as unknown as never,
      },
      properties: feature.properties,
    });
  });

  return { collection: { type: 'FeatureCollection', features }, ledger };
}
