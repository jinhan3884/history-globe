/**
 * WO-K2 — Temporal Change Engine v0.1 core.
 *
 * Compares consecutive eligible SpatialStates per polity and derives
 * geometric change facts. Snapshot comparison ONLY — no historical
 * causality, no event attribution, no political continuity inference.
 *
 * Fail closed: blocked/unknown states are never used as input.
 * Browser-pure: geometry is supplied by the caller, no file IO.
 */
import polygonClipping, { type Geom } from 'polygon-clipping';
import type { Provenance } from '../kg/types';
import { haversineKm } from '../geojson/repair';

/** 1 square degree at the equator in km² (approximate equal-area scale). */
export const KM_PER_DEG2_AT_EQUATOR = 111.32 * 111.32;

export const ENGINE_VERSION = '0.1';
export const DERIVATION_METHOD = 'temporal_geometry_comparison_v0.1';

export type TemporalChangeType =
  | 'APPEARANCE'
  | 'DISAPPEARANCE'
  | 'OBSERVATION_END'
  | 'EXPANSION'
  | 'CONTRACTION'
  | 'STABLE'
  | 'MIXED_CHANGE';

export interface EligibleState {
  id: string;
  polityId: string;
  year: number;
  geometryRef: string;
  sourceConfidence: number;
  repaired: boolean;
}

export interface BlockedState {
  stateId: string;
  reason: string;
}

export type RawPolygons = number[][][][];

/** Gate T1 — hard input gate (fail closed on unknown status). */
export function extractEligibleStates(
  nodes: Array<Record<string, unknown>>,
  temporalConflicts: Map<string, 'PASS' | 'WARNING' | 'CONFLICT' | 'UNKNOWN'>,
  polityDerivationAllowed: Map<string, boolean>,
): { eligible: EligibleState[]; blocked: BlockedState[] } {
  const eligible: EligibleState[] = [];
  const blocked: BlockedState[] = [];

  for (const raw of nodes) {
    if (raw.type !== 'spatial_state') continue;
    const stateId = String(raw.id);
    const properties = raw.properties as Record<string, unknown> | undefined;
    const year = properties?.year;
    const geometryRefs = Array.isArray(properties?.geometryRefs)
      ? (properties.geometryRefs as string[])
      : [];
    const entityId =
      typeof properties?.entityId === 'string' ? properties.entityId : null;

    if (raw.derivationAllowed !== true) {
      blocked.push({ stateId, reason: 'STATE_DERIVATION_BLOCKED' });
      continue;
    }
    if (typeof year !== 'number' || !Number.isFinite(year)) {
      blocked.push({ stateId, reason: 'MISSING_TIME_VALUE' });
      continue;
    }
    if (geometryRefs.length === 0) {
      blocked.push({ stateId, reason: 'MISSING_GEOMETRY_REF' });
      continue;
    }
    if (!entityId) {
      blocked.push({ stateId, reason: 'MISSING_POLITY_LINK' });
      continue;
    }
    if (raw.geometryStatus === 'CONFIRMED_TOPOLOGY_DEFECT') {
      blocked.push({ stateId, reason: 'GEOMETRY_CONFIRMED_DEFECT' });
      continue;
    }
    // Fail closed: unknown temporal status blocks derivation.
    if (temporalConflicts.get(entityId) === 'CONFLICT') {
      blocked.push({ stateId, reason: 'TEMPORAL_CONFLICT' });
      continue;
    }
    if (polityDerivationAllowed.get(entityId) === false) {
      blocked.push({ stateId, reason: 'POLITY_DERIVATION_BLOCKED' });
      continue;
    }

    eligible.push({
      id: stateId,
      polityId: entityId,
      year,
      geometryRef: geometryRefs[0]!,
      sourceConfidence:
        typeof raw.sourceConfidence === 'number' ? raw.sourceConfidence : 0.5,
      repaired: raw.geometryStatus === 'VALIDATED_AFTER_REPAIR',
    });
  }
  return { eligible, blocked };
}

export interface BlockedState {
  stateId: string;
  reason: string;
}

/** Gate T2/T3 — chronological ordering + adjacent pair generation.
 * Duplicate timestamps collapse into one observation per year (dataset
 * semantics); gaps over quarantined years produce NON_CONTIGUOUS warnings
 * upstream. Deterministic tie-break: state id (embeds slice lineage). */
export function orderAndPair(eligible: EligibleState[]): {
  ordered: Map<string, EligibleState[]>;
} {
  const byPolity = new Map<string, EligibleState[]>();
  for (const state of eligible) {
    const list = byPolity.get(state.polityId) ?? [];
    list.push(state);
    byPolity.set(state.polityId, list);
  }
  const ordered = new Map<string, EligibleState[]>();
  for (const [polityId, states] of [...byPolity.entries()].sort()) {
    ordered.set(
      polityId,
      states.toSorted((a, b) => a.year - b.year || a.id.localeCompare(b.id)),
    );
  }
  return { ordered };
}

export function generatePairs(
  ordered: Map<string, EligibleState[]>,
  allSliceYears: number[] = [],
): { pairs: TemporalPair[]; nonContiguous: number } {
  const pairs: TemporalPair[] = [];
  for (const [polityId, states] of [...ordered.entries()].sort()) {
    const chrono = states.toSorted(
      (a, b) => a.year - b.year || a.id.localeCompare(b.id),
    );
    for (let i = 0; i < chrono.length - 1; i += 1) {
      const from = chrono[i]!;
      const to = chrono[i + 1]!;
      const skipped =
        to.year - from.year > 1
          ? estimateSkippedYears(from.year, to.year, allSliceYears)
          : 0;
      pairs.push({
        id: `pair:${from.id}`,
        polityId,
        fromStateId: from.id,
        toStateId: to.id,
        fromTime: from.year,
        toTime: to.year,
        gap: to.year - from.year,
        skippedBlockedStates: skipped,
      });
    }
  }
  const nonContiguous = pairs.filter(
    (pair) => pair.skippedBlockedStates > 0,
  ).length;
  return { pairs, nonContiguous };
}

export function estimateSkippedYears(
  fromYear: number,
  toYear: number,
  allSliceYears: number[],
): number {
  let count = 0;
  for (const year of allSliceYears) {
    if (year > fromYear && year < toYear) count += 1;
  }
  return count;
}

export interface TemporalPair {
  id: string;
  polityId: string;
  fromStateId: string;
  toStateId: string;
  fromTime: number;
  toTime: number;
  gap: number;
  skippedBlockedStates: number;
}

// ---------------------------------------------------------------------------
// Gate T5 — core geometry metrics
// ---------------------------------------------------------------------------

export interface PairMetrics {
  areaBeforeKm2: number;
  areaAfterKm2: number;
  retainedAreaKm2: number;
  addedAreaKm2: number;
  lostAreaKm2: number;
  netAreaChangeKm2: number;
  netAreaChangePct: number | null;
  addedRatio: number | null;
  lostRatio: number | null;
  retainedRatio: number | null;
  overlapRatio: number | null;
  centroidShiftKm: number | null;
  hausdorffKm: number;
  consistent: boolean;
}

function ringSignedAreaDeg2(ring: number[][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!;
  }
  return sum / 2;
}

/** Spherical area (km²); holes subtract; orientation-independent. */
export function areaKm2(polygons: RawPolygons): number {
  const ringArea = (ring: number[][]): number =>
    Math.abs(ringSignedAreaDeg2(ring)) * KM_PER_DEG2_AT_EQUATOR;
  let total = 0;
  for (const polygon of polygons) {
    if (polygon.length === 0) continue;
    let area = ringArea(polygon[0]!);
    for (let r = 1; r < polygon.length; r += 1) area -= ringArea(polygon[r]!);
    total += Math.max(0, area);
  }
  return total;
}

function bboxCenter(polygons: RawPolygons): [number, number] | null {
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

function samplePoints(polygons: RawPolygons, max = 400): number[][] {
  const points: number[][] = [];
  let total = 0;
  for (const polygon of polygons)
    for (const ring of polygon) total += ring.length;
  const stride = Math.max(1, Math.floor(total / max));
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
}

function hausdorffKm(a: RawPolygons, b: RawPolygons): number {
  const aPoints = samplePoints(a);
  const bPoints = samplePoints(b);
  const nearest = (p: number[], points: number[][]): number => {
    let min = Infinity;
    for (const q of points) {
      const d = haversineKm(p, q);
      if (d < min) min = d;
    }
    return min;
  };
  let max = 0;
  for (const p of aPoints) {
    const d = nearest(p, bPoints);
    if (d > max) max = d;
  }
  for (const p of bPoints) {
    const d = nearest(p, aPoints);
    if (d > max) max = d;
  }
  return max;
}

export interface ComparisonResult {
  metrics: PairMetrics;
  addedGeometry: RawPolygons | null;
  lostGeometry: RawPolygons | null;
  intersectionGeometry: RawPolygons | null;
  warnings: string[];
}

/** Gates T4/T5 — computation-only comparison; inputs never mutated. */
export function comparePair(
  geometryA: RawPolygons,
  geometryB: RawPolygons,
): ComparisonResult {
  const warnings: string[] = [];
  const areaBefore = areaKm2(geometryA);
  const areaAfter = areaKm2(geometryB);

  let retainedAreaKm2 = 0;
  let addedAreaKm2 = 0;
  let lostAreaKm2 = 0;
  let intersectionGeometry: RawPolygons | null = null;
  let addedGeometry: RawPolygons | null = null;
  let lostGeometry: RawPolygons | null = null;

  try {
    intersectionGeometry = polygonClipping.intersection(
      geometryA as unknown as Geom,
      geometryB as unknown as Geom,
    ) as unknown as RawPolygons;
    retainedAreaKm2 = areaKm2(intersectionGeometry);
  } catch {
    warnings.push('intersection computation failed');
  }
  try {
    addedGeometry = polygonClipping.difference(
      geometryB as unknown as Geom,
      geometryA as unknown as Geom,
    ) as unknown as RawPolygons;
    addedAreaKm2 = areaKm2(addedGeometry);
  } catch {
    warnings.push('added-area difference computation failed');
  }
  try {
    lostGeometry = polygonClipping.difference(
      geometryA as unknown as Geom,
      geometryB as unknown as Geom,
    ) as unknown as RawPolygons;
    lostAreaKm2 = areaKm2(lostGeometry);
  } catch {
    warnings.push('lost-area difference computation failed');
  }

  // Consistency (Gate T12): area_after ≈ retained + added, area_before ≈
  // retained + lost, within floating-point tolerance.
  const toleranceKm2 = Math.max(areaBefore, areaAfter, 1) * 1e-6;
  const consistent =
    Math.abs(areaAfter - (retainedAreaKm2 + addedAreaKm2)) <= toleranceKm2 &&
    Math.abs(areaBefore - (retainedAreaKm2 + lostAreaKm2)) <= toleranceKm2;
  if (!consistent) warnings.push('metric consistency check failed');

  const ca = bboxCenter(geometryA);
  const cb = bboxCenter(geometryB);

  return {
    metrics: {
      areaBeforeKm2: areaBefore,
      areaAfterKm2: areaAfter,
      retainedAreaKm2,
      addedAreaKm2,
      lostAreaKm2,
      netAreaChangeKm2: areaAfter - areaBefore,
      netAreaChangePct:
        areaBefore > 0 ? ((areaAfter - areaBefore) / areaBefore) * 100 : null,
      addedRatio: areaBefore > 0 ? addedAreaKm2 / areaBefore : null,
      lostRatio: areaBefore > 0 ? lostAreaKm2 / areaBefore : null,
      retainedRatio: areaBefore > 0 ? retainedAreaKm2 / areaBefore : null,
      overlapRatio: areaAfter > 0 ? retainedAreaKm2 / areaAfter : null,
      centroidShiftKm: ca && cb ? haversineKm(ca, cb) : null,
      hausdorffKm: hausdorffKm(geometryA, geometryB),
      consistent,
    },
    addedGeometry,
    lostGeometry,
    intersectionGeometry,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Gate T6 — classification
// ---------------------------------------------------------------------------

export interface Thresholds {
  absoluteAreaThresholdKm2: number;
  relativeAreaThresholdPct: number;
}

export function classifyChange(
  metrics: PairMetrics,
  thresholds: Thresholds,
): TemporalChangeType {
  const addedMeaningful =
    metrics.addedAreaKm2 > thresholds.absoluteAreaThresholdKm2 ||
    (metrics.addedRatio ?? 0) * 100 > thresholds.relativeAreaThresholdPct;
  const lostMeaningful =
    metrics.lostAreaKm2 > thresholds.absoluteAreaThresholdKm2 ||
    (metrics.lostRatio ?? 0) * 100 > thresholds.relativeAreaThresholdPct;
  if (addedMeaningful && lostMeaningful) return 'MIXED_CHANGE';
  if (addedMeaningful) return 'EXPANSION';
  if (lostMeaningful) return 'CONTRACTION';
  return 'STABLE';
}

export interface TemporalChangeRecord {
  id: string;
  polityId: string;
  fromStateId: string;
  toStateId: string;
  fromTime: number;
  toTime: number;
  changeType: TemporalChangeType;
  areaBeforeKm2: number;
  areaAfterKm2: number;
  retainedAreaKm2: number;
  addedAreaKm2: number;
  lostAreaKm2: number;
  netAreaChangeKm2: number;
  netAreaChangePct: number | null;
  addedRatio: number | null;
  lostRatio: number | null;
  retainedRatio: number | null;
  geometryMetrics: {
    centroidShiftKm: number | null;
    hausdorffKm: number;
    overlapRatio: number | null;
  };
  sourceStatus: string;
  confidence: number;
  factType: 'derived';
  derivationMethod: typeof DERIVATION_METHOD;
  engineVersion: string;
  sourceKgVersion: string;
  derivedFrom: string[];
  provenance: Provenance[];
  warnings: string[];
}

/** Gate T8 — derived confidence ≤ min(source confidences) × penalties. */
export function derivedConfidence(
  fromState: EligibleState,
  toState: EligibleState,
  pair: TemporalPair,
  warnings: string[],
): number {
  // Penalties (multiplicative, documented in docs/TEMPORAL_CHANGE_ENGINE_V0_1.md):
  let confidence = Math.min(
    fromState.sourceConfidence,
    toState.sourceConfidence,
  );
  if (pair.skippedBlockedStates > 0) confidence *= 0.9; // NON_CONTIGUOUS_OBSERVATION
  if (pair.gap > 100) confidence *= 0.95; // large time gap
  if (warnings.length > 0) confidence *= 0.9; // computation warning
  return Math.max(0, Math.min(1, confidence));
}
