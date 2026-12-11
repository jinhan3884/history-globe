import polygonClipping, {
  type Geom,
  type MultiPolygon as ClippingMultiPolygon,
} from 'polygon-clipping';
import { boundsOfGeometry, polygonsOfGeometry } from './containment';
import type { Bounds } from './containment';
import type {
  Feature,
  FeatureCollection,
  FeatureProperties,
  Position,
} from './types';

/**
 * Merges *unnamed* polygon fragments into the named polity they overlap.
 *
 * The source dataset (historical-basemaps) contains polygons that carry no
 * `NAME` at all: usually a leftover boundary fragment of a territory that is
 * also present as a properly named feature. Because the renderer draws later
 * features on top, such a fragment can cover the named feature's core and a
 * click resolves to the unnamed feature — the knowledge panel then shows its
 * neutral "details unavailable" state even though a named polity covers the
 * point underneath.
 *
 * The repair is deliberately conservative and fully reported:
 *  - A feature is a *fragment* when it has no usable `NAME` (absent, null or
 *    blank after trimming). Named features are potential *parents*.
 *  - A fragment merges into the named feature it overlaps most, but only if
 *    that overlap covers at least `minFragmentOverlap` of the fragment's own
 *    area (default 0.5).
 *  - When a second named feature overlaps the fragment by more than half of
 *    the best parent's overlap, the fragment is ambiguous and is skipped: two
 *    candidate parents make a silent union unsafe.
 *  - A fragment that overlaps no named feature is skipped (`no-parent`).
 *
 * Every decision carries the source index, the parent index/name, the
 * fragment area, the best overlap area and its fraction, plus the ranked list
 * of every named feature that overlaps the fragment — so a report can be
 * reproduced byte-for-byte from the same input.
 *
 * The merge keeps *all* of the parent's original properties and appends
 * `MERGED_FRAGMENT_INDICES` (original feature indices) and
 * `MERGED_FRAGMENT_PROPERTIES` (the fragments' original `properties` objects,
 * by reference, verbatim), so nothing the parent carried is lost.
 *
 * Pure: neither function mutates its input.
 */

const DEFAULT_MIN_FRAGMENT_OVERLAP = 0.5;

export interface UnnamedFragmentMergeOptions {
  /** Minimum fraction of the fragment's own area that must overlap the best
   *  named parent for a merge to be allowed. Default `0.5`. */
  minFragmentOverlap?: number;
}

interface ResolvedOptions {
  minFragmentOverlap: number;
}

function resolveOptions(
  options?: UnnamedFragmentMergeOptions,
): ResolvedOptions {
  const minFragmentOverlap =
    options?.minFragmentOverlap ?? DEFAULT_MIN_FRAGMENT_OVERLAP;
  if (!Number.isFinite(minFragmentOverlap)) {
    throw new RangeError(
      `minFragmentOverlap must be a finite fraction, got ${minFragmentOverlap}`,
    );
  }
  if (minFragmentOverlap < 0 || minFragmentOverlap > 1) {
    throw new RangeError(
      `minFragmentOverlap must be in [0, 1], got ${minFragmentOverlap}`,
    );
  }
  return { minFragmentOverlap };
}

/** `NAME` is usable only when it is a non-blank string. */
function usableName(properties: FeatureProperties): string | null {
  const name = properties.NAME;
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed === '' ? null : trimmed;
}

function toClippingMultiPolygon(
  geometry: Feature['geometry'],
): ClippingMultiPolygon {
  return polygonsOfGeometry(geometry) as unknown as ClippingMultiPolygon;
}

function ringSignedArea(ring: readonly Position[]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    area += a[0]! * b[1]! - b[0]! * a[1]!;
  }
  return area / 2;
}

/**
 * Area in squared degrees. Rings are wound consistently by `polygon-clipping`
 * (holes opposite the outer ring), so the signed ring areas of one polygon add
 * up to "outer minus holes"; taking the absolute value per polygon keeps the
 * magnitude right without depending on winding direction.
 */
function multiPolygonArea(geom: ClippingMultiPolygon): number {
  let area = 0;
  for (const poly of geom) {
    let signed = 0;
    for (const ring of poly)
      signed += ringSignedArea(ring as unknown as Position[]);
    area += Math.abs(signed);
  }
  return area;
}

function bboxesIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.minLon <= b.maxLon &&
    b.minLon <= a.maxLon &&
    a.minLat <= b.maxLat &&
    b.minLat <= a.maxLat
  );
}

/** One named feature that overlaps a fragment, with the overlap measurement. */
export interface FragmentParentCandidate {
  index: number;
  name: string;
  overlapArea: number;
  /** `overlapArea` divided by the fragment's own area. */
  fraction: number;
}

export type UnnamedFragmentSkipReason =
  'no-parent' | 'insufficient-overlap' | 'ambiguous';

/** A single merge-or-skip decision for one unnamed fragment. */
export interface UnnamedFragmentDecision {
  /** Index of the fragment in the source collection. */
  sourceIndex: number;
  action: 'merge' | 'skip';
  /** Present only when `action === 'skip'`. */
  reason?: UnnamedFragmentSkipReason;
  /** Best named parent index, or `null` when nothing overlaps. */
  parentIndex: number | null;
  parentName: string | null;
  fragmentArea: number;
  /** Overlap area with the best parent (0 when there is none). */
  overlapArea: number;
  /** `overlapArea / fragmentArea` (0 when there is no parent). */
  fraction: number;
  /** Every named feature overlapping the fragment, ranked by overlap. */
  candidates: FragmentParentCandidate[];
}

function emptyDecision(
  sourceIndex: number,
  fragmentArea: number,
): UnnamedFragmentDecision {
  return {
    sourceIndex,
    action: 'skip',
    reason: 'no-parent',
    parentIndex: null,
    parentName: null,
    fragmentArea,
    overlapArea: 0,
    fraction: 0,
    candidates: [],
  };
}

/**
 * Decide, for every unnamed fragment, whether it can be merged into the named
 * feature it overlaps most. Pure; computes intersections but does not build
 * the merged collection.
 */
export function findUnnamedFragmentMerges(
  collection: FeatureCollection,
  options?: UnnamedFragmentMergeOptions,
): UnnamedFragmentDecision[] {
  const { minFragmentOverlap } = resolveOptions(options);
  const features = collection.features;
  const geometries = features.map((feature) =>
    toClippingMultiPolygon(feature.geometry),
  );
  const bounds = features.map((feature) => boundsOfGeometry(feature.geometry));
  const names = features.map((feature) => usableName(feature.properties));

  const decisions: UnnamedFragmentDecision[] = [];

  for (let i = 0; i < features.length; i++) {
    if (names[i] !== null) continue; // named feature — never a fragment
    const fragmentGeom = geometries[i]!;
    const fragmentBounds = bounds[i];
    const fragmentArea = multiPolygonArea(fragmentGeom);
    if (fragmentArea <= 0 || !fragmentBounds) {
      decisions.push(emptyDecision(i, fragmentArea));
      continue;
    }

    const candidates: FragmentParentCandidate[] = [];
    for (let j = 0; j < features.length; j++) {
      if (j === i) continue;
      const name = names[j];
      if (name === null) continue;
      const parentBounds = bounds[j];
      if (!parentBounds || !bboxesIntersect(fragmentBounds, parentBounds)) {
        continue;
      }
      let intersection: ClippingMultiPolygon;
      try {
        intersection = polygonClipping.intersection(
          fragmentGeom as Geom,
          geometries[j] as Geom,
        ) as ClippingMultiPolygon;
      } catch {
        continue; // a broken pair cannot be measured; treat as non-overlapping
      }
      if (intersection.length === 0) continue;
      const overlapArea = multiPolygonArea(intersection);
      if (overlapArea <= 0) continue;
      candidates.push({
        index: j,
        name,
        overlapArea,
        fraction: overlapArea / fragmentArea,
      });
    }

    // Largest overlap wins; ties fall back to the lower source index.
    candidates.sort(
      (a, b) => b.overlapArea - a.overlapArea || a.index - b.index,
    );

    const best = candidates[0];
    if (!best) {
      decisions.push(emptyDecision(i, fragmentArea));
      continue;
    }

    const second = candidates[1];
    const isAmbiguous =
      second !== undefined && second.overlapArea > best.overlapArea / 2;

    if (isAmbiguous) {
      decisions.push({
        sourceIndex: i,
        action: 'skip',
        reason: 'ambiguous',
        parentIndex: best.index,
        parentName: best.name,
        fragmentArea,
        overlapArea: best.overlapArea,
        fraction: best.fraction,
        candidates,
      });
      continue;
    }
    if (best.fraction < minFragmentOverlap) {
      decisions.push({
        sourceIndex: i,
        action: 'skip',
        reason: 'insufficient-overlap',
        parentIndex: best.index,
        parentName: best.name,
        fragmentArea,
        overlapArea: best.overlapArea,
        fraction: best.fraction,
        candidates,
      });
      continue;
    }
    decisions.push({
      sourceIndex: i,
      action: 'merge',
      parentIndex: best.index,
      parentName: best.name,
      fragmentArea,
      overlapArea: best.overlapArea,
      fraction: best.fraction,
      candidates,
    });
  }

  return decisions;
}

function toFeatureGeometry(geom: ClippingMultiPolygon): Feature['geometry'] {
  if (geom.length === 1) {
    return {
      type: 'Polygon',
      coordinates: geom[0]! as unknown as Position[][],
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: geom as unknown as Position[][][],
  };
}

function asNumberArray(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is number => typeof entry === 'number')
    : [];
}

function asPropertiesArray(value: unknown): FeatureProperties[] {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is FeatureProperties =>
          typeof entry === 'object' && entry !== null,
      )
    : [];
}

/**
 * Apply the decisions: union every mergeable fragment into its parent, drop
 * the fragment, and record what was merged on the parent. Returns a new
 * collection; the input is untouched. Running this on its own output is a
 * no-op (no unnamed fragments remain), so the repair is idempotent.
 */
export function mergeUnnamedFragments(
  collection: FeatureCollection,
  options?: UnnamedFragmentMergeOptions,
): FeatureCollection {
  const decisions = findUnnamedFragmentMerges(collection, options);
  const merges = decisions.filter(
    (
      decision,
    ): decision is UnnamedFragmentDecision & {
      action: 'merge';
      parentIndex: number;
    } => decision.action === 'merge' && decision.parentIndex !== null,
  );
  if (merges.length === 0) {
    return { type: 'FeatureCollection', features: collection.features.slice() };
  }

  const sourcesByParent = new Map<number, number[]>();
  for (const merge of merges) {
    const sources = sourcesByParent.get(merge.parentIndex);
    if (sources) sources.push(merge.sourceIndex);
    else sourcesByParent.set(merge.parentIndex, [merge.sourceIndex]);
  }
  const removed = new Set<number>(merges.map((merge) => merge.sourceIndex));

  const features: Feature[] = [];
  for (let i = 0; i < collection.features.length; i++) {
    if (removed.has(i)) continue;
    const original = collection.features[i]!;
    const sources = sourcesByParent.get(i);
    if (!sources) {
      features.push(original);
      continue;
    }
    sources.sort((a, b) => a - b);

    let geom = toClippingMultiPolygon(original.geometry);
    for (const sourceIndex of sources) {
      const fragment = collection.features[sourceIndex]!;
      geom = polygonClipping.union(
        geom as Geom,
        toClippingMultiPolygon(fragment.geometry) as Geom,
      ) as ClippingMultiPolygon;
    }

    const properties: FeatureProperties = {
      ...original.properties,
      MERGED_FRAGMENT_INDICES: [
        ...asNumberArray(original.properties.MERGED_FRAGMENT_INDICES),
        ...sources,
      ],
      MERGED_FRAGMENT_PROPERTIES: [
        ...asPropertiesArray(original.properties.MERGED_FRAGMENT_PROPERTIES),
        ...sources.map(
          (sourceIndex) => collection.features[sourceIndex]!.properties,
        ),
      ],
    };

    features.push({
      ...original,
      geometry: toFeatureGeometry(geom),
      properties,
    });
  }

  return { type: 'FeatureCollection', features };
}
