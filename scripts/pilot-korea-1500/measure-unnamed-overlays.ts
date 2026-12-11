/**
 * Drill-pick review — measurement harness (decision support, not shipped).
 *
 * Question: how often does a click land on an unnamed polygon that draws
 * above a named one, and how ambiguous would a "fall back to the topmost
 * named entity under the pointer" rule be?
 *
 * Method: for every slice, sample points inside each NAMED feature (ring
 * centroids of its polygons), then compute the full set of features
 * containing each sample point. Report:
 *   shadowed     — topmost containing feature is unnamed
 *   recoverable  — shadowed AND at least one named feature is below it
 *   ambiguous    — recoverable AND ≥2 named features are below it
 *   unresolvable — shadowed with no named feature below
 *
 * Usage: npx tsx scripts/pilot-korea-1500/measure-unnamed-overlays.ts
 */

import { readdirSync, readFileSync } from 'node:fs';
import {
  boundsOfGeometry,
  pointInPolygon,
  polygonsOfGeometry,
} from '../../src/geojson/containment';
import type { Bounds } from '../../src/geojson/containment';
import type { Feature, FeatureCollection, Position } from '../../src/geojson/types';

const FILES = readdirSync('data')
  .filter((name) => /^world_(?:bc)?\d+\.geojson$/.test(name))
  .sort();

interface Slice {
  features: Feature[];
  bounds: (Bounds | null)[];
  names: string[];
}

interface Sample {
  point: Position;
  namedBelow: number;
  named: boolean;
}

function loadSlice(file: string): Slice {
  const collection = JSON.parse(readFileSync(`data/${file}`, 'utf8')) as FeatureCollection;
  return {
    features: collection.features,
    bounds: collection.features.map((feature) => boundsOfGeometry(feature.geometry)),
    names: collection.features.map((feature) =>
      typeof feature.properties.NAME === 'string' ? feature.properties.NAME : '',
    ),
  };
}

/**
 * Interior sample points of ONE feature: a grid over its bounding box, kept
 * where the feature's own rings contain the point (centroids alone fall
 * outside concave or island geometries and would measure the wrong thing).
 */
function interiorSamples(feature: Feature, bound: Bounds, limit: number): Position[] {
  const polygons = polygonsOfGeometry(feature.geometry);
  const inside = (point: Position): boolean =>
    polygons.some((polygon) => pointInPolygon(point, polygon));
  const points: Position[] = [];
  const spanX = bound.maxLon - bound.minLon;
  const spanY = bound.maxLat - bound.minLat;
  for (let iy = 1; iy <= 6 && points.length < limit; iy += 1) {
    for (let ix = 1; ix <= 6 && points.length < limit; ix += 1) {
      const point: Position = [
        bound.minLon + (spanX * ix) / 7,
        bound.minLat + (spanY * iy) / 7,
      ];
      if (inside(point)) points.push(point);
    }
  }
  return points;
}

function containingFeatures(slice: Slice, point: Position): Sample {
  const hits: boolean[] = [];
  slice.features.forEach((feature, index) => {
    const bound = slice.bounds[index] ?? null;
    if (
      bound === null ||
      point[0] < bound.minLon ||
      point[0] > bound.maxLon ||
      point[1] < bound.minLat ||
      point[1] > bound.maxLat
    ) {
      return;
    }
    const name = slice.names[index] ?? '';
    for (const polygon of polygonsOfGeometry(feature.geometry)) {
      if (pointInPolygon(point, polygon)) {
        hits.push(name.length > 0);
        return;
      }
    }
  });
  const topmost = hits[hits.length - 1];
  const namedBelow = hits.filter((named) => named).length;
  return { point, namedBelow, named: topmost === true };
}

interface Totals {
  slices: number;
  namedFeatures: number;
  samples: number;
  shadowed: number;
  recoverable: number;
  ambiguous: number;
  unresolvable: number;
  multiNamedOverlap: number;
}

const totals: Totals = {
  slices: 0,
  namedFeatures: 0,
  samples: 0,
  shadowed: 0,
  recoverable: 0,
  ambiguous: 0,
  unresolvable: 0,
  multiNamedOverlap: 0,
};

const perSlice: { slice: string; named: number; samples: number; shadowed: number; recoverable: number; unresolvable: number }[] = [];

for (const file of FILES) {
  const slice = loadSlice(file);
  totals.slices += 1;
  let sliceSamples = 0;
  let shadowed = 0;
  let recoverable = 0;
  let unresolvable = 0;

  for (const feature of slice.features) {
    const name = typeof feature.properties.NAME === 'string' ? feature.properties.NAME : '';
    if (name.length === 0) continue;
    totals.namedFeatures += 1;
    const ownBound = slice.bounds[slice.features.indexOf(feature)] ?? null;
    const samples = ownBound === null ? [] : interiorSamples(feature, ownBound, 3);
    for (const point of samples) {
      sliceSamples += 1;
      totals.samples += 1;
      const hit = containingFeatures(slice, point);
      if (hit.named) {
        if (hit.namedBelow > 1) totals.multiNamedOverlap += 1;
        continue;
      }
      totals.shadowed += 1;
      shadowed += 1;
      if (hit.namedBelow === 0) {
        totals.unresolvable += 1;
        unresolvable += 1;
      } else {
        totals.recoverable += 1;
        recoverable += 1;
        if (hit.namedBelow > 1) totals.ambiguous += 1;
      }
    }
  }
  if (shadowed > 0) perSlice.push({ slice: file, named: slice.features.length, samples: sliceSamples, shadowed, recoverable, unresolvable });
}

console.info(
  JSON.stringify(
    {
      totals,
      worstSlices: perSlice.sort((a, b) => b.shadowed - a.shadowed).slice(0, 10),
    },
    null,
    2,
  ),
);
