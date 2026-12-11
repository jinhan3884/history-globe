/**
 * Point-in-polygon containment for the generic GeoJSON layer.
 *
 * The MVP dataset carries no point geometry, so every "which polity covers
 * this place" question is answered by testing a longitude/latitude pair
 * against the real polygon rings. This module is pure and framework-free:
 * the Cesium layer never imports it, and it never mutates its inputs.
 *
 * Semantics:
 *  - Even-odd ray casting across every ring of a polygon, so an inner ring
 *    (hole) correctly excludes its interior.
 *  - A point exactly on an edge or vertex may return either result; the
 *    dataset's rings are digitised with ~1e-4° noise, so callers must not
 *    build behaviour on boundary membership.
 *  - Longitudes are compared in the [-180, 180] frame of the input; no
 *    dateline normalisation is applied (the MVP dataset crosses no dateline
 *    feature that needs it — flagged by the M2 diagnostics instead).
 */

import type {
  Feature,
  FeatureCollection,
  Geometry,
  LinearRing,
  MultiPolygon,
  Polygon,
  Position,
} from './types';

/** Longitude/latitude bounds; the order matches GeoJSON position order. */
export interface Bounds {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

function ringBounds(ring: LinearRing, bounds: Bounds): void {
  for (const position of ring) {
    const lon = position[0];
    const lat = position[1];
    bounds.minLon = Math.min(bounds.minLon, lon);
    bounds.maxLon = Math.max(bounds.maxLon, lon);
    bounds.minLat = Math.min(bounds.minLat, lat);
    bounds.maxLat = Math.max(bounds.maxLat, lat);
  }
}

/** Bounding box of any supported geometry; `null` for empty geometries. */
export function boundsOfGeometry(geometry: Geometry): Bounds | null {
  const bounds: Bounds = {
    minLon: Infinity,
    minLat: Infinity,
    maxLon: -Infinity,
    maxLat: -Infinity,
  };
  let seen = false;
  for (const polygon of polygonsOfGeometry(geometry)) {
    for (const ring of polygon) {
      if (ring.length === 0) continue;
      seen = true;
      ringBounds(ring, bounds);
    }
  }
  return seen ? bounds : null;
}

/** Rings of a single ring (even-odd ray cast, closed rings included). */
export function pointInRing(point: Position, ring: LinearRing): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const current = ring[i];
    const previous = ring[j];
    if (current === undefined || previous === undefined) continue;
    const xi = current[0];
    const yi = current[1];
    const xj = previous[0];
    const yj = previous[1];
    const straddles = yi > y !== yj > y;
    if (!straddles) continue;
    const crossingX = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (x < crossingX) inside = !inside;
  }
  return inside;
}

/** Outer ring minus holes, via even-odd parity over all rings. */
export function pointInPolygon(point: Position, polygon: Polygon): boolean {
  let inside = false;
  for (const ring of polygon) {
    if (ring.length < 3) continue;
    if (pointInRing(point, ring)) inside = !inside;
  }
  return inside;
}

export function pointInMultiPolygon(
  point: Position,
  multiPolygon: MultiPolygon,
): boolean {
  for (const polygon of multiPolygon) {
    if (pointInPolygon(point, polygon)) return true;
  }
  return false;
}

/**
 * Ring list of either geometry type, normalised to polygons. `Geometry` is a
 * plain interface (not a discriminated union), so the coordinate union has to
 * be narrowed by hand.
 */
export function polygonsOfGeometry(geometry: Geometry): MultiPolygon {
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates as MultiPolygon;
  }
  return [geometry.coordinates as Polygon];
}

export function geometryContainsPoint(
  geometry: Geometry,
  point: Position,
): boolean {
  return pointInMultiPolygon(point, polygonsOfGeometry(geometry));
}

/**
 * Every feature whose geometry covers the point. The result keeps input
 * order, so overlapping features are reported in dataset order and the
 * caller decides which one a click would resolve to (the renderer draws the
 * later feature on top).
 */
export function featuresContainingPoint(
  collection: FeatureCollection,
  point: Position,
): Feature[] {
  const hits: Feature[] = [];
  for (const feature of collection.features) {
    if (geometryContainsPoint(feature.geometry, point)) hits.push(feature);
  }
  return hits;
}
