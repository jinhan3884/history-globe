/**
 * Point-in-polygon containment (used to answer "which polity covers this
 * coordinate" for the Korea-1500 pilot).
 */
import { describe, expect, it } from 'vitest';
import {
  boundsOfGeometry,
  featuresContainingPoint,
  geometryContainsPoint,
  pointInPolygon,
  pointInRing,
} from '../src/geojson/containment';
import type { FeatureCollection, Position } from '../src/geojson/types';

const square = (min: number, max: number): Position[] => [
  [min, min],
  [max, min],
  [max, max],
  [min, max],
  [min, min],
];

describe('pointInRing', () => {
  it('detects inside and outside of a closed ring', () => {
    expect(pointInRing([0.5, 0.5], square(0, 1))).toBe(true);
    expect(pointInRing([1.5, 0.5], square(0, 1))).toBe(false);
    expect(pointInRing([0.5, 2.0], square(0, 1))).toBe(false);
  });

  it('ignores degenerate rings instead of throwing', () => {
    expect(pointInRing([0, 0], [])).toBe(false);
    expect(pointInRing([0, 0], [[0, 0]])).toBe(false);
  });
});

describe('pointInPolygon', () => {
  it('excludes the interior of a hole', () => {
    const withHole = [square(0, 10), square(4, 6)];
    expect(pointInPolygon([1, 1], withHole)).toBe(true);
    expect(pointInPolygon([5, 5], withHole)).toBe(false);
    expect(pointInPolygon([7, 7], withHole)).toBe(true);
  });
});

describe('geometryContainsPoint', () => {
  const multiPolygon = {
    type: 'MultiPolygon' as const,
    coordinates: [[square(0, 1)], [square(10, 11)]],
  };

  it('is true for any part of a MultiPolygon', () => {
    expect(geometryContainsPoint(multiPolygon, [0.5, 0.5])).toBe(true);
    expect(geometryContainsPoint(multiPolygon, [10.5, 10.5])).toBe(true);
    expect(geometryContainsPoint(multiPolygon, [5, 5])).toBe(false);
  });

  it('reports the bounding box of every part', () => {
    expect(boundsOfGeometry(multiPolygon)).toEqual({
      minLon: 0,
      minLat: 0,
      maxLon: 11,
      maxLat: 11,
    });
    expect(boundsOfGeometry({ type: 'Polygon', coordinates: [] })).toBeNull();
  });
});

describe('featuresContainingPoint', () => {
  const collection: FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [square(0, 4)] }, properties: { NAME: 'First' } },
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [square(2, 6)] }, properties: { NAME: 'Second' } },
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [square(2, 6)] }, properties: { NAME: null } },
    ],
  };

  it('returns every covering feature in dataset order (last one draws on top)', () => {
    const hits = featuresContainingPoint(collection, [3, 3]);
    expect(hits.map((feature) => feature.properties.NAME)).toEqual([
      'First',
      'Second',
      null,
    ]);
  });

  it('returns an empty list for a point outside all features', () => {
    expect(featuresContainingPoint(collection, [20, 20])).toEqual([]);
  });
});
