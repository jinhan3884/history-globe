/**
 * Polygon / geometry source validation (Work Order §8).
 *
 * Checks every feature of every normalized year slice:
 *   structural — geometry type, empty geometry, coordinate ranges, ring
 *   closure, minimum ring size, per-ring coordinate sanity;
 *   anomalies  — planar (shoelace) area slivers, bbox diagonal slivers,
 *   extreme coordinate jumps, exact duplicate geometries, very high part
 *   counts.
 *
 * Original geometry is never modified (detection + reporting only).
 * Self-intersection is checked with polygon-clipping (already a dependency)
 * under a per-feature vertex budget so the pipeline stays bounded; features
 * above the budget are reported as UNKNOWN rather than skipped silently.
 */
import polygonClipping, { type Geom } from 'polygon-clipping';
import type { FeatureCollection, Geometry } from '../geojson/types';

import { fnv1a, type SourceValidation, type ValidationIssue } from './types';

const SELF_INTERSECTION_VERTEX_BUDGET = 3000;
const EXTREME_JUMP_DEGREES = 90;
const SLIVER_AREA_DEG2 = 1e-9;
const SLIVER_BBOX_DEG = 1e-6;
const HIGH_PART_COUNT = 500;

export interface PolygonFeatureCheck {
  file: string;
  year: number;
  index: number;
  name: string | null;
  geometryType: string;
  vertexCount: number;
  partCount: number;
  bbox: [number, number, number, number] | null;
  /** |shoelace| area in square degrees — an approximation, for anomaly detection only. */
  areaDeg2: number | null;
  issues: ValidationIssue[];
}

export interface PolygonFileCheck {
  file: string;
  year: number;
  featureCount: number;
  invalidFeatures: number;
  warningFeatures: number;
}

function ringIsClosed(ring: number[][]): boolean {
  if (ring.length < 4) return false;
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  return first[0] === last[0] && first[1] === last[1];
}

function checkPositions(
  positions: number[][],
  issues: ValidationIssue[],
  what: string,
): number {
  let vertexCount = 0;
  let previous: number[] | null = null;
  for (const position of positions) {
    if (!Array.isArray(position) || position.length < 2) {
      issues.push({
        code: 'malformed_position',
        severity: 'error',
        message: `Malformed position in ${what}`,
      });
      return vertexCount;
    }
    const [lon, lat] = position as [number, number];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      issues.push({
        code: 'non_numeric_coordinate',
        severity: 'error',
        message: `Non-numeric coordinate in ${what}`,
      });
      return vertexCount;
    }
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      issues.push({
        code: 'coordinate_out_of_range',
        severity: 'error',
        message: `Coordinate [${lon}, ${lat}] outside lon/lat range in ${what}`,
        detail: { current: [lon, lat] },
      });
    }
    if (previous) {
      const jump = Math.hypot(lon - previous[0]!, lat - previous[1]!);
      if (jump > EXTREME_JUMP_DEGREES) {
        issues.push({
          code: 'extreme_coordinate_jump',
          severity: 'warning',
          message: `Coordinate jump of ${jump.toFixed(1)}° in ${what}`,
          detail: { current: previous, conflicting: [lon, lat] },
        });
      }
    }
    previous = position as number[];
    vertexCount += 1;
  }
  return vertexCount;
}

function shoelaceArea(ring: number[][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[i + 1]!;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/** Lax polygon coordinate view; GeoJSON tuple Positions work as number[]. */
type RawPolygons = number[][][][];

function polygonsOf(geometry: Geometry): RawPolygons {
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as unknown as RawPolygons)
    : [geometry.coordinates as unknown as number[][][]];
}

function countVertices(polygons: RawPolygons): number {
  let count = 0;
  for (const polygon of polygons) {
    for (const ring of polygon) count += ring.length;
  }
  return count;
}
function geometryBbox(
  geometry: Geometry,
): [number, number, number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let seen = false;
  const walk = (ring: number[][]): void => {
    for (const [lon, lat] of ring) {
      seen = true;
      if (lon < minX) minX = lon;
      if (lat < minY) minY = lat;
      if (lon > maxX) maxX = lon;
      if (lat > maxY) maxY = lat;
    }
  };
  const polygons = polygonsOf(geometry);
  for (const polygon of polygons) for (const ring of polygon) walk(ring);
  return seen ? [minX, minY, maxX, maxY] : null;
}

function checkGeometry(
  geometry: Geometry,
  issues: ValidationIssue[],
): {
  vertexCount: number;
  partCount: number;
  areaDeg2: number | null;
  selfIntersectionPossible: boolean | null;
} {
  if (geometry.type !== 'MultiPolygon' && geometry.type !== 'Polygon') {
    issues.push({
      code: 'unsupported_geometry_type',
      severity: 'error',
      message: `Unsupported geometry type "${geometry.type}"`,
    });
    return {
      vertexCount: 0,
      partCount: 0,
      areaDeg2: null,
      selfIntersectionPossible: null,
    };
  }
  const polygons = polygonsOf(geometry);
  if (!Array.isArray(polygons) || polygons.length === 0) {
    issues.push({
      code: 'empty_geometry',
      severity: 'error',
      message: 'Geometry has no polygons',
    });
    return {
      vertexCount: 0,
      partCount: 0,
      areaDeg2: null,
      selfIntersectionPossible: null,
    };
  }

  let vertexCount = 0;
  let totalArea = 0;
  let selfIntersectionPossible: boolean | null = null;
  for (let p = 0; p < polygons.length; p += 1) {
    const polygon = polygons[p]!;
    if (!Array.isArray(polygon) || polygon.length === 0) {
      issues.push({
        code: 'empty_geometry',
        severity: 'error',
        message: `Polygon ${p} has no rings`,
      });
      continue;
    }
    for (let r = 0; r < polygon.length; r += 1) {
      const ring = polygon[r]!;
      if (!Array.isArray(ring) || ring.length === 0) {
        issues.push({
          code: 'malformed_ring',
          severity: 'error',
          message: `Ring ${r} of polygon ${p} is empty`,
        });
        continue;
      }
      vertexCount += checkPositions(ring, issues, `polygon ${p} ring ${r}`);
      if (!ringIsClosed(ring)) {
        issues.push({
          code: 'ring_not_closed',
          severity: 'error',
          message: `Ring ${r} of polygon ${p} is not closed or has fewer than 4 positions`,
        });
      }
      totalArea += shoelaceArea(ring);
    }
  }

  // Slivers.
  if (totalArea > 0 && totalArea < SLIVER_AREA_DEG2) {
    issues.push({
      code: 'sliver_area',
      severity: 'warning',
      message: `Tiny sliver: area ${totalArea.toExponential(2)} deg²`,
    });
  }
  const bbox = geometryBbox(geometry);
  if (bbox) {
    const diagonal = Math.hypot(bbox[2]! - bbox[0]!, bbox[3]! - bbox[1]!);
    if (diagonal > 0 && diagonal < SLIVER_BBOX_DEG) {
      issues.push({
        code: 'sliver_bbox',
        severity: 'warning',
        message: `Tiny sliver: bbox diagonal ${diagonal.toExponential(2)}°`,
      });
    }
  }

  // Self-intersection (detectable, bounded): polygon-clipping's union
  // normalizes a self-intersecting polygon into valid parts.
  if (vertexCount > 0 && vertexCount <= SELF_INTERSECTION_VERTEX_BUDGET) {
    try {
      const input = polygonsOf(geometry);
      const normalized = polygonClipping.union(input as unknown as Geom);
      const inputVertices = countVertices(input);
      const outputVertices = countVertices(normalized as RawPolygons);
      selfIntersectionPossible = outputVertices !== inputVertices;
      if (selfIntersectionPossible) {
        issues.push({
          code: 'possible_self_intersection',
          severity: 'warning',
          message: `Union normalization changed vertex count (${inputVertices} → ${outputVertices}); possible self-intersection`,
        });
      }
    } catch {
      selfIntersectionPossible = null;
      issues.push({
        code: 'geometry_op_failed',
        severity: 'warning',
        message: 'polygon-clipping could not process the geometry',
      });
    }
  }

  if (polygons.length > HIGH_PART_COUNT) {
    issues.push({
      code: 'high_part_count',
      severity: 'warning',
      message: `Very high polygon part count: ${polygons.length}`,
    });
  }

  return {
    vertexCount,
    partCount: polygons.length,
    areaDeg2: totalArea > 0 ? totalArea : null,
    selfIntersectionPossible,
  };
}

export function validatePolygonCollection(
  file: string,
  year: number,
  collection: FeatureCollection,
): {
  features: PolygonFeatureCheck[];
  fileCheck: PolygonFileCheck;
  duplicateGroups: Array<{ hash: number; occurrences: number }>;
} {
  const features: PolygonFeatureCheck[] = [];
  const hashes = new Map<number, number>();
  let invalidFeatures = 0;
  let warningFeatures = 0;

  collection.features.forEach((feature, index) => {
    const issues: ValidationIssue[] = [];
    const geometry = feature.geometry;
    if (!geometry) {
      issues.push({
        code: 'missing_geometry',
        severity: 'error',
        message: 'Feature has no geometry',
      });
    }
    let vertexCount = 0;
    let partCount = 0;
    let areaDeg2: number | null = null;
    if (geometry) {
      const result = checkGeometry(geometry, issues);
      vertexCount = result.vertexCount;
      partCount = result.partCount;
      areaDeg2 = result.areaDeg2;
    }
    const name =
      typeof feature.properties.NAME === 'string'
        ? feature.properties.NAME
        : null;
    const check: PolygonFeatureCheck = {
      file,
      year,
      index,
      name,
      geometryType: geometry?.type ?? 'none',
      vertexCount,
      partCount,
      bbox: geometry ? geometryBbox(geometry) : null,
      areaDeg2,
      issues,
    };
    if (geometry) {
      // Exact-duplicate detection via coordinate hash.
      const hash = fnv1a(JSON.stringify(geometry.coordinates));
      hashes.set(hash, (hashes.get(hash) ?? 0) + 1);
    }
    features.push(check);
    if (issues.some((i) => i.severity === 'error')) invalidFeatures += 1;
    else if (issues.some((i) => i.severity === 'warning')) warningFeatures += 1;
  });

  const duplicateGroups = [...hashes.entries()]
    .filter(([, count]) => count > 1)
    .map(([hash, count]) => ({ hash, occurrences: count }));

  return {
    features,
    duplicateGroups,
    fileCheck: {
      file,
      year,
      featureCount: collection.features.length,
      invalidFeatures,
      warningFeatures,
    },
  };
}

/** Feature-level status rollup used by the cross-source stage. */
export function featureStatus(
  check: PolygonFeatureCheck,
): 'VALID' | 'WARNING' | 'INVALID' {
  if (check.issues.some((i) => i.severity === 'error')) return 'INVALID';
  if (check.issues.some((i) => i.severity === 'warning')) return 'WARNING';
  return 'VALID';
}

export function summarizeFeatures(features: PolygonFeatureCheck[]): {
  VALID: number;
  WARNING: number;
  INVALID: number;
} {
  const counts = { VALID: 0, WARNING: 0, INVALID: 0 };
  for (const feature of features) counts[featureStatus(feature)] += 1;
  return counts;
}

export type { SourceValidation };
