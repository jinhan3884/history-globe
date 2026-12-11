/**
 * Polygon Repair Execution v0.1 — repair module unit tests.
 */
import { describe, expect, it } from 'vitest';
import {
  ACCEPTANCE,
  applyPostPipelineRepairs,
  geodesicAreaKm2,
  haversineKm,
  type RepairLedgerEntry,
  type RepairStrategy,
} from '../src/geojson/repair';
import type { Feature, FeatureCollection } from '../src/geojson/types';
import type { RepairEntry } from '../src/geojson/report';

function polygonFeature(coordinates: number[][][][]): Feature {
  return {
    type: 'Feature',
    geometry: { type: 'MultiPolygon', coordinates: coordinates as never },
    properties: { NAME: 'Test' },
  };
}

const cleanSquare: number[][][][] = [
  [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
];

const bowtie: number[][][][] = [
  [
    [
      [0, 0],
      [2, 2],
      [2, 0],
      [0, 2],
      [0, 0],
    ],
  ],
];

interface Fixture {
  preTrim: FeatureCollection;
  postTrim: FeatureCollection;
  strategies: Map<string, RepairStrategy>;
  entries: RepairEntry[];
}

function fixture(
  pre: number[][][][],
  post: number[][][][],
  strategy: RepairStrategy,
): Fixture {
  const entries: RepairEntry[] = [];
  return {
    preTrim: { type: 'FeatureCollection', features: [polygonFeature(pre)] },
    postTrim: { type: 'FeatureCollection', features: [polygonFeature(post)] },
    strategies: new Map([['world_100.geojson#features[0]', strategy]]),
    entries,
  };
}

function run(
  fixtureData: Fixture,
  mode: 'none' | 'a' | 'ab' | 'abc',
): {
  result: ReturnType<typeof applyPostPipelineRepairs>;
} {
  const result = applyPostPipelineRepairs(
    'world_100.geojson',
    fixtureData.preTrim,
    fixtureData.postTrim,
    mode,
    fixtureData.strategies,
    fixtureData.entries,
  );
  return { result };
}

describe('post-pipeline repair (Gates R1/R3/R5)', () => {
  it('mode none never repairs', () => {
    const { result } = run(fixture(bowtie, bowtie, 'B'), 'none');
    expect(result.ledger[0]!.method).toBe('NOT_ELIGIBLE');
    expect(result.ledger[0]!.accepted).toBe(false);
  });

  it('Strategy A guard reverts a trim-introduced defect', () => {
    const { result } = run(fixture(cleanSquare, bowtie, 'A'), 'a');
    expect(result.ledger[0]!.method).toBe('REVERT_TO_PRE_TRIM');
    expect(result.ledger[0]!.accepted).toBe(true);
    expect(result.collection.features[0]!.geometry).toEqual(
      cleanSquare[0] && {
        type: 'MultiPolygon',
        coordinates: cleanSquare,
      },
    );
  });

  it('does not revert when the pre-trim geometry is also defective', () => {
    // Strategy A only; pre-trim defective → guard cannot fix; B not enabled.
    const { result } = run(fixture(bowtie, bowtie, 'A'), 'a');
    expect(result.collection.features[0]!.geometry).toEqual(
      bowtie[0] && {
        type: 'MultiPolygon',
        coordinates: bowtie,
      },
    );
  });

  it('Strategy B union repair accepts a clean bowtie fix in mode ab', () => {
    const { result } = run(fixture(bowtie, bowtie, 'B'), 'ab');
    const entry: RepairLedgerEntry = result.ledger[0]!;
    expect(entry.strategy).toBe('B');
    expect(entry.accepted).toBe(true);
    expect(entry.metrics!.valid_after).toBe(true);
    expect(Math.abs(entry.metrics!.area_delta_pct)).toBeLessThanOrEqual(
      ACCEPTANCE.maxAreaDeltaPct,
    );
    expect(entry.metrics!.islands_lost).toBe(0);
  });

  it('Strategy C is applied only in mode abc (machine-accepted gate)', () => {
    const ab = run(fixture(bowtie, bowtie, 'C'), 'ab');
    expect(ab.result.ledger[0]!.method).toBe('NOT_ELIGIBLE');

    const abc = run(fixture(bowtie, bowtie, 'C'), 'abc');
    expect(abc.result.ledger[0]!.strategy).toBe('C');
    expect(abc.result.ledger[0]!.accepted).toBe(true);
  });

  it('Strategy E features are never repaired', () => {
    const { result } = run(fixture(bowtie, bowtie, 'E'), 'abc');
    expect(result.ledger[0]!.method).toBe('NOT_ELIGIBLE');
    expect(result.ledger[0]!.strategy).toBe('E');
  });

  it('unlisted features are never repaired', () => {
    const data = fixture(bowtie, bowtie, 'B');
    data.strategies = new Map(); // no allowlist entry
    const { result } = run(data, 'abc');
    expect(result.ledger[0]!.strategy).toBe('UNLISTED');
    expect(result.ledger[0]!.accepted).toBe(false);
  });

  it('clean features pass through untouched', () => {
    const { result } = run(fixture(cleanSquare, cleanSquare, 'B'), 'abc');
    expect(result.ledger).toHaveLength(0);
    expect(result.collection.features[0]!.geometry).toEqual(
      cleanSquare[0] && {
        type: 'MultiPolygon',
        coordinates: cleanSquare,
      },
    );
  });
});

describe('geodesic metrics', () => {
  it('computes the spherical area of a 1°×1° equatorial square', () => {
    const area = geodesicAreaKm2([
      [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
          [0, 0],
        ],
      ],
    ]);
    // True value ≈ 12,366–12,400 km² depending on the Earth model.
    expect(area).toBeGreaterThan(12_000);
    expect(area).toBeLessThan(12_800);
  });

  it('computes haversine distance for one degree of longitude at the equator', () => {
    expect(haversineKm([0, 0], [1, 0])).toBeCloseTo(111.19, 0);
    expect(haversineKm([0, 0], [0, 0])).toBe(0);
  });
});
