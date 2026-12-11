/**
 * WO-K2 Temporal Change Engine v0.1 — unit tests.
 *
 * Covers the T1 hard gate, T2/T3 ordering+pairing, T5 metrics, T6
 * classification, T8 confidence, and the T12 invariants.
 */
import { describe, expect, it } from 'vitest';
import type { Thresholds } from '../src/knowledge/temporalChangeEngine';
import {
  areaKm2,
  classifyChange,
  comparePair,
  derivedConfidence,
  estimateSkippedYears,
  extractEligibleStates,
  generatePairs,
  type EligibleState,
  type TemporalPair,
} from '../src/knowledge/temporalChangeEngine';

// ---------------------------------------------------------------------------
// T1 — hard input gate
// ---------------------------------------------------------------------------

function state(
  overrides: Partial<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    id: 'ha:spatial:a:100',
    type: 'spatial_state',
    derivationAllowed: true,
    geometryStatus: 'VALIDATED',
    sourceConfidence: 0.9,
    properties: {
      year: 100,
      entityId: 'ha:polity:a',
      geometryRefs: ['world_100.geojson#features[3]'],
      ...((overrides.properties ?? {}) as Record<string, unknown>),
    },
    ...overrides,
  };
}

describe('T1 eligible-state gate', () => {
  it('accepts clean eligible states', () => {
    const { eligible, blocked } = extractEligibleStates(
      [state()],
      new Map([['ha:polity:a', 'PASS']]),
      new Map([['ha:polity:a', true]]),
    );
    expect(eligible).toHaveLength(1);
    expect(blocked).toHaveLength(0);
  });

  it('blocks derivationAllowed=false states (STATE_DERIVATION_BLOCKED)', () => {
    const { blocked } = extractEligibleStates(
      [state({ derivationAllowed: false })],
      new Map(),
      new Map(),
    );
    expect(blocked[0]!.reason).toBe('STATE_DERIVATION_BLOCKED');
  });

  it('blocks quarantined geometry (GEOMETRY_CONFIRMED_DEFECT)', () => {
    const { blocked } = extractEligibleStates(
      [state({ geometryStatus: 'CONFIRMED_TOPOLOGY_DEFECT' })],
      new Map(),
      new Map(),
    );
    expect(blocked[0]!.reason).toBe('GEOMETRY_CONFIRMED_DEFECT');
  });

  it('blocks temporal-conflict states (TEMPORAL_CONFLICT)', () => {
    const { blocked } = extractEligibleStates(
      [state()],
      new Map([['ha:polity:a', 'CONFLICT']]),
      new Map(),
    );
    expect(blocked[0]!.reason).toBe('TEMPORAL_CONFLICT');
  });

  it('blocks states with missing time or geometry ref', () => {
    const noTime = extractEligibleStates(
      [state({ properties: { geometryRefs: ['x'] } })],
      new Map(),
      new Map(),
    );
    expect(noTime.blocked[0]!.reason).toBe('MISSING_TIME_VALUE');
    const noRef = extractEligibleStates(
      [state({ properties: { year: 100 } })],
      new Map(),
      new Map(),
    );
    expect(noRef.blocked[0]!.reason).toBe('MISSING_GEOMETRY_REF');
  });

  it('blocks polity-level derivation-blocked states', () => {
    const { blocked } = extractEligibleStates(
      [state()],
      new Map([['ha:polity:a', 'PASS']]),
      new Map([['ha:polity:a', false]]),
    );
    expect(blocked[0]!.reason).toBe('POLITY_DERIVATION_BLOCKED');
  });
});

// ---------------------------------------------------------------------------
// T2/T3 — ordering + pairs
// ---------------------------------------------------------------------------

describe('T2/T3 ordering and pairing', () => {
  const eligible: EligibleState[] = [
    {
      id: 's100',
      polityId: 'p1',
      year: 100,
      geometryRef: 'f#0',
      sourceConfidence: 1,
      repaired: false,
    },
    {
      id: 's300',
      polityId: 'p1',
      year: 300,
      geometryRef: 'f#1',
      sourceConfidence: 1,
      repaired: false,
    },
    {
      id: 's200',
      polityId: 'p1',
      year: 200,
      geometryRef: 'f#2',
      sourceConfidence: 1,
      repaired: false,
    },
  ];
  it('orders ascending and creates adjacent pairs', () => {
    const ordered = new Map<string, EligibleState[]>([['p1', eligible]]);
    const { pairs } = generatePairs(ordered, [100, 200, 300]);
    expect(pairs.map((pair) => pair.fromStateId)).toEqual(['s100', 's200']);
    expect(pairs[1]!.toStateId).toBe('s300');
  });

  it('reports non-contiguous gaps via skipped year counting', () => {
    const ordered = new Map<string, EligibleState[]>([
      ['p1', [eligible[0]!, eligible[1]!]],
    ]);
    const { pairs, nonContiguous } = generatePairs(ordered, [100, 200, 300]);
    expect(pairs[0]!.gap).toBe(200);
    expect(pairs[0]!.skippedBlockedStates).toBe(1); // year 200 in dataset, not eligible here
    expect(nonContiguous).toBe(1);
  });

  it('estimateSkippedYears counts intervening slice years', () => {
    expect(estimateSkippedYears(100, 300, [100, 150, 200, 300])).toBe(2);
    expect(estimateSkippedYears(100, 300, [100, 300])).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// T5 — metrics
// ---------------------------------------------------------------------------

const squareA: number[][][][] = [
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
const squareB: number[][][][] = [
  [
    [
      [0.5, 0],
      [1.5, 0],
      [1.5, 1],
      [0.5, 1],
      [0.5, 0],
    ],
  ],
];

describe('T5 metrics', () => {
  it('computes spherical polygon area', () => {
    const area = areaKm2(squareA);
    // 1° × 1° at the equator ≈ 12,300 km²
    expect(area).toBeGreaterThan(12_000);
    expect(area).toBeLessThan(12_600);
  });

  it('compares a pair with added/lost/retained consistency', () => {
    const result = comparePair(squareA, squareB);
    const { metrics } = result;
    expect(metrics.consistent).toBe(true);
    // Overlap is a 0.5° × 1° strip ≈ half the original area.
    expect(metrics.retainedAreaKm2).toBeGreaterThan(5_000);
    expect(metrics.retainedAreaKm2).toBeLessThan(7_000);
    expect(metrics.addedAreaKm2).toBeGreaterThan(5_000);
    expect(metrics.lostAreaKm2).toBeGreaterThan(5_000);
    // area_after ≈ retained + added within tolerance.
    expect(
      Math.abs(
        metrics.areaAfterKm2 - (metrics.retainedAreaKm2 + metrics.addedAreaKm2),
      ),
    ).toBeLessThan(1);
  });
});

// ---------------------------------------------------------------------------
// T6 — classification
// ---------------------------------------------------------------------------

describe('T6 classification', () => {
  const thresholds: Thresholds = {
    absoluteAreaThresholdKm2: 1000,
    relativeAreaThresholdPct: 5,
  };
  const base = {
    areaBeforeKm2: 10000,
    areaAfterKm2: 10000,
    retainedAreaKm2: 10000,
    addedAreaKm2: 0,
    lostAreaKm2: 0,
    netAreaChangeKm2: 0,
    netAreaChangePct: 0,
    addedRatio: 0,
    lostRatio: 0,
    retainedRatio: 1,
    overlapRatio: 1,
    centroidShiftKm: 0,
    hausdorffKm: 0,
    consistent: true,
  };
  it('classifies STABLE when nothing meaningful changes', () => {
    expect(
      classifyChange(
        {
          ...base,
          addedRatio: 0.0001,
          lostRatio: 0.0001,
          addedAreaKm2: 1,
          lostAreaKm2: 1,
        },
        thresholds,
      ),
    ).toBe('STABLE');
  });
  it('classifies EXPANSION when added is meaningful and lost is not', () => {
    expect(
      classifyChange(
        { ...base, addedAreaKm2: 3000, addedRatio: 0.3 },
        thresholds,
      ),
    ).toBe('EXPANSION');
  });
  it('classifies CONTRACTION when lost is meaningful', () => {
    expect(
      classifyChange(
        {
          ...base,
          lostAreaKm2: 3000,
          lostRatio: 0.3,
          addedAreaKm2: 0,
          addedRatio: 0,
        },
        thresholds,
      ),
    ).toBe('CONTRACTION');
  });
  it('classifies MIXED_CHANGE when both sides are meaningful', () => {
    expect(
      classifyChange(
        {
          ...base,
          addedAreaKm2: 3000,
          addedRatio: 0.3,
          lostAreaKm2: 2000,
          lostRatio: 0.2,
        },
        thresholds,
      ),
    ).toBe('MIXED_CHANGE');
  });
});

// ---------------------------------------------------------------------------
// T8 — confidence
// ---------------------------------------------------------------------------

describe('T8 derived confidence', () => {
  const from: EligibleState = {
    id: 'a',
    polityId: 'p',
    year: 100,
    geometryRef: 'f#0',
    sourceConfidence: 0.9,
    repaired: false,
  };
  const to: EligibleState = {
    id: 'b',
    polityId: 'p',
    year: 200,
    geometryRef: 'f#1',
    sourceConfidence: 0.8,
    repaired: false,
  };
  const pair: TemporalPair = {
    id: 'pair:a',
    polityId: 'p',
    fromStateId: 'a',
    toStateId: 'b',
    fromTime: 100,
    toTime: 200,
    gap: 100,
    skippedBlockedStates: 0,
  } as never as TemporalPair;
  it('never exceeds min(source confidences)', () => {
    const confidence = derivedConfidence(from, to, pair, []);
    expect(confidence).toBeLessThanOrEqual(0.8);
    expect(confidence).toBeCloseTo(0.8, 5);
  });
  it('applies penalties for non-contiguous and warnings', () => {
    const penalized = derivedConfidence(
      from,
      to,
      { ...pair, skippedBlockedStates: 2 },
      ['warning'],
    );
    expect(penalized).toBeLessThan(0.8);
  });
});
