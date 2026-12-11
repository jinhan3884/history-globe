import { describe, expect, it } from 'vitest';
import rawWorld1500 from '../data/world_1500.geojson?raw';
import { featuresContainingPoint } from '../src/geojson/containment';
import {
  findUnnamedFragmentMerges,
  mergeUnnamedFragments,
} from '../src/geojson/unnamedFragments';
import type {
  Feature,
  FeatureCollection,
  FeatureProperties,
  Position,
} from '../src/geojson/types';

function square(
  x: number,
  y: number,
  size: number,
  properties: FeatureProperties,
): Feature {
  const ring: Position[] = [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
    [x, y],
  ];
  return {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [ring] },
    properties,
  };
}

function namedSquare(
  x: number,
  y: number,
  size: number,
  name: string,
): Feature {
  return square(x, y, size, { NAME: name, BORDERPRECISION: 1 });
}

function fc(...features: Feature[]): FeatureCollection {
  return { type: 'FeatureCollection', features };
}

const FRAGMENT_PROPERTIES: FeatureProperties = { BORDERPRECISION: 1 };

describe('findUnnamedFragmentMerges', () => {
  it('merges a fragment that mostly overlaps one named parent', () => {
    // Fragment 36 deg² sits entirely inside parent A (100 deg²): fraction 1.
    const decisions = findUnnamedFragmentMerges(
      fc(namedSquare(0, 0, 10, 'A'), square(2, 2, 6, FRAGMENT_PROPERTIES)),
    );
    expect(decisions).toHaveLength(1);
    const decision = decisions[0]!;
    expect(decision.action).toBe('merge');
    expect(decision.parentIndex).toBe(0);
    expect(decision.parentName).toBe('A');
    expect(decision.fragmentArea).toBeCloseTo(36, 5);
    expect(decision.overlapArea).toBeCloseTo(36, 5);
    expect(decision.fraction).toBeCloseTo(1, 5);
  });

  it('skips when two parents overlap the fragment about equally', () => {
    // Fragment spans x∈[0,10]; A covers [0,5] and B covers [5,10], 50 each.
    const decisions = findUnnamedFragmentMerges(
      fc(
        namedSquare(-5, 0, 10, 'A'),
        namedSquare(5, 0, 10, 'B'),
        square(0, 0, 10, FRAGMENT_PROPERTIES),
      ),
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0]!.action).toBe('skip');
    expect(decisions[0]!.reason).toBe('ambiguous');
    expect(decisions[0]!.candidates).toHaveLength(2);
  });

  it('skips an overlap below the configured threshold', () => {
    // Overlap is a 4x4=16 deg² corner of a 100 deg² fragment: fraction 0.16.
    const decisions = findUnnamedFragmentMerges(
      fc(namedSquare(0, 0, 4, 'A'), square(0, 0, 10, FRAGMENT_PROPERTIES)),
    );
    expect(decisions[0]!.action).toBe('skip');
    expect(decisions[0]!.reason).toBe('insufficient-overlap');
  });

  it('skips a fragment with no overlapping named feature', () => {
    const decisions = findUnnamedFragmentMerges(
      fc(namedSquare(0, 0, 10, 'A'), square(50, 50, 5, FRAGMENT_PROPERTIES)),
    );
    expect(decisions[0]!.action).toBe('skip');
    expect(decisions[0]!.reason).toBe('no-parent');
    expect(decisions[0]!.parentIndex).toBeNull();
  });

  it('never treats a named feature as a fragment', () => {
    const decisions = findUnnamedFragmentMerges(
      fc(namedSquare(0, 0, 10, 'A'), namedSquare(5, 5, 10, 'B')),
    );
    expect(decisions).toHaveLength(0);
  });

  it('treats a blank NAME as unnamed and an absent NAME as unnamed', () => {
    const blank = square(2, 2, 6, { NAME: '   ' });
    const absent = square(3, 3, 6, { BORDERPRECISION: 1 });
    const decisions = findUnnamedFragmentMerges(
      fc(namedSquare(0, 0, 20, 'A'), blank, absent),
    );
    expect(decisions.map((decision) => decision.sourceIndex)).toEqual([1, 2]);
    expect(decisions.every((decision) => decision.action === 'merge')).toBe(
      true,
    );
  });
});

describe('mergeUnnamedFragments', () => {
  it('unions the fragment into its parent and drops the fragment', () => {
    const fragment = square(2, 2, 6, FRAGMENT_PROPERTIES);
    const merged = mergeUnnamedFragments(
      fc(namedSquare(0, 0, 10, 'A'), fragment),
    );
    expect(merged.features).toHaveLength(1);
    const parent = merged.features[0]!;
    expect(parent.properties.NAME).toBe('A');
    expect(parent.properties.MERGED_FRAGMENT_INDICES).toEqual([1]);
    const mergedProperties = parent.properties
      .MERGED_FRAGMENT_PROPERTIES as FeatureProperties[];
    expect(mergedProperties).toHaveLength(1);
    // The fragment's original properties object is retained verbatim.
    expect(mergedProperties[0]).toBe(fragment.properties);
    // The parent's geometry now covers the fragment's south-west corner.
    const contained = featuresContainingPoint(merged, [4, 4]);
    expect(contained.some((feature) => feature.properties.NAME === 'A')).toBe(
      true,
    );
  });

  it('leaves an ambiguous fragment in place', () => {
    const input = fc(
      namedSquare(-5, 0, 10, 'A'),
      namedSquare(5, 0, 10, 'B'),
      square(0, 0, 10, FRAGMENT_PROPERTIES),
    );
    const merged = mergeUnnamedFragments(input);
    expect(merged.features).toHaveLength(3);
    expect(merged.features[2]!.properties.NAME).toBeUndefined();
  });

  it('is idempotent: a second pass changes nothing', () => {
    const input = fc(
      namedSquare(0, 0, 10, 'A'),
      square(2, 2, 6, FRAGMENT_PROPERTIES),
    );
    const once = mergeUnnamedFragments(input);
    const twice = mergeUnnamedFragments(once);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
    expect(twice.features).toHaveLength(1);
  });

  it('is deterministic: same input yields identical output', () => {
    const input = fc(
      namedSquare(0, 0, 10, 'A'),
      namedSquare(5, 5, 10, 'B'),
      square(2, 2, 6, FRAGMENT_PROPERTIES),
      square(6, 6, 3, FRAGMENT_PROPERTIES),
    );
    const first = mergeUnnamedFragments(input);
    const second = mergeUnnamedFragments(input);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(findUnnamedFragmentMerges(input))).toBe(
      JSON.stringify(findUnnamedFragmentMerges(input)),
    );
  });

  it('does not mutate its input', () => {
    const input = fc(
      namedSquare(0, 0, 10, 'A'),
      square(2, 2, 6, FRAGMENT_PROPERTIES),
    );
    const before = JSON.stringify(input);
    mergeUnnamedFragments(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('repaired data/world_1500.geojson', () => {
  const collection = JSON.parse(rawWorld1500) as FeatureCollection;

  it('names the nation that contains Seoul', () => {
    const hits = featuresContainingPoint(collection, [126.978, 37.566]);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((feature) => feature.properties.NAME === 'Korea')).toBe(
      true,
    );
  });

  it('has no unnamed feature covering Seoul', () => {
    const hits = featuresContainingPoint(collection, [126.978, 37.566]);
    const unnamed = hits.filter((feature) => {
      const name = feature.properties.NAME;
      return typeof name !== 'string' || name.trim() === '';
    });
    expect(unnamed).toHaveLength(0);
  });
});
