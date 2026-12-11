/**
 * WO-K5 Historical Pattern & Sequence Engine v0.1 — unit tests.
 *
 * P2 same-time buckets, P3 change sequences, P4 run detection, P5 transition
 * matrix, P6 event sequence buckets, P7 recurrence, P8/P9 relation chains +
 * branching/cycles, P12 confidence bound.
 */
import { describe, expect, it } from 'vitest';
import {
  boundedPatternConfidence,
  bucketByTime,
  buildChangeSequences,
  buildEventSequences,
  detectRecurrences,
  detectRelationChains,
  detectRuns,
  transitionMatrix,
  type ChangeSequence,
  type EventRecord,
  type RelationshipRecord,
  type TemporalChangeFact,
} from '../src/knowledge/patternEngine';

const change = (
  overrides: Partial<TemporalChangeFact>,
): TemporalChangeFact => ({
  id: 'c1',
  polityId: 'p1',
  fromTime: 100,
  toTime: 200,
  changeType: 'EXPANSION',
  confidence: 0.8,
  continuity: 'CONTIGUOUS',
  ...overrides,
});

const seqOf = (types: string[]): ChangeSequence => ({
  polityId: 'p1',
  sequence: types,
  items: types.map((_type, i) => ({
    temporalChangeId: `c${i}`,
    fromTime: i * 100,
    toTime: (i + 1) * 100,
    confidence: 0.8,
    nonContiguous: false,
  })),
  confidence: 0.8,
  derivedFrom: types.map((_, i) => `c${i}`),
});

describe('P2 same-time buckets', () => {
  it('never imposes order within a same-time bucket', () => {
    const buckets = bucketByTime(
      [
        { id: 'A', time: 1453 },
        { id: 'B', time: 1453 },
        { id: 'C', time: 1454 },
      ],
      (item) => item.time,
    );
    expect(buckets).toHaveLength(2);
    expect(buckets[0]!.map((item) => item.id).sort()).toEqual(['A', 'B']);
    expect(buckets[1]![0]!.id).toBe('C');
  });
});

describe('P3 change sequences', () => {
  it('builds pair-fact sequences per polity, sorted by time, excluding boundary facts', () => {
    const byPolity = new Map<string, TemporalChangeFact[]>([
      [
        'p1',
        [
          change({ id: 'c1', changeType: 'EXPANSION', fromTime: 100 }),
          change({ id: 'c2', changeType: 'CONTRACTION', fromTime: 200 }),
          change({ id: 'c3', changeType: 'STABLE', fromTime: 300 }),
        ],
      ],
    ]);
    const sequences = buildChangeSequences(byPolity);
    expect(sequences[0]!.sequence).toEqual([
      'EXPANSION',
      'CONTRACTION',
      'STABLE',
    ]);
    expect(sequences[0]!.derivedFrom).toEqual(['c1', 'c2', 'c3']);
  });
});

describe('P4 run detection', () => {
  it('detects runs at or above the threshold', () => {
    const runs = detectRuns(
      [
        seqOf([
          'EXPANSION',
          'EXPANSION',
          'CONTRACTION',
          'CONTRACTION',
          'CONTRACTION',
        ]),
      ],
      2,
    );
    const types = runs.map((run) => run.patternType).sort();
    expect(types).toContain('REPEATED_EXPANSION');
    expect(types).toContain('REPEATED_CONTRACTION');
    expect(
      runs.find((r) => r.patternType === 'REPEATED_EXPANSION')!.runLength,
    ).toBe(2);
    expect(
      runs.find((r) => r.patternType === 'REPEATED_CONTRACTION')!.runLength,
    ).toBe(3);
  });

  it('does not emit runs below the threshold', () => {
    const runs = detectRuns([seqOf(['EXPANSION', 'CONTRACTION'])], 3);
    expect(runs).toHaveLength(0);
  });

  it('labels long STABLE runs LONG_STABILITY', () => {
    const runs = detectRuns(
      [seqOf(['STABLE', 'STABLE', 'STABLE', 'STABLE'])],
      3,
    );
    expect(runs[0]!.patternType).toBe('LONG_STABILITY');
  });
});

describe('P5 transition matrix', () => {
  it('computes counts and support', () => {
    const matrix = transitionMatrix([
      { ...seqOf(['EXPANSION', 'CONTRACTION', 'EXPANSION']), polityId: 'p1' },
      { ...seqOf(['EXPANSION', 'CONTRACTION']), polityId: 'p2' },
    ]);
    const expansionToContraction = matrix.find(
      (m) => m.fromType === 'EXPANSION' && m.toType === 'CONTRACTION',
    );
    expect(expansionToContraction!.count).toBe(2);
    expect(expansionToContraction!.polityCount).toBe(2);
    expect(expansionToContraction!.support).toBeGreaterThan(0);
  });
});

describe('P6/P7 event sequences + recurrence', () => {
  const event = (
    overrides: Partial<EventRecord> & { id: string },
  ): EventRecord => ({
    polityId: 'p1',
    startTime: 100,
    endTime: 100,
    eventType: 'SUCCESSION',
    confidence: 0.8,
    sourceStatus: 'VALIDATED',
    ...overrides,
  });

  it('buckets same-time events without forced order', () => {
    const sequences = buildEventSequences(
      new Map<string, EventRecord[]>([
        [
          'p1',
          [
            event({ id: 'e1', eventType: 'FOUNDATION', startTime: 100 }),
            event({ id: 'e2', eventType: 'SUCCESSION', startTime: 100 }),
            event({ id: 'e3', eventType: 'DISSOLUTION', startTime: 200 }),
          ],
        ],
      ]),
    );
    expect(sequences[0]!.buckets).toHaveLength(2);
    expect(sequences[0]!.buckets[0]!.length).toBe(2);
  });

  it('detects recurrence at or above the threshold', () => {
    const recurrences = detectRecurrences(
      new Map<string, EventRecord[]>([
        [
          'p1',
          [
            event({ id: 'e1' }),
            event({ id: 'e2', startTime: 150 }),
            event({ id: 'e3', startTime: 200 }),
          ],
        ],
      ]),
      2,
    );
    expect(recurrences).toHaveLength(1);
    expect(recurrences[0]!.patternType).toBe('RECURRENCE');
    expect(recurrences[0]!.occurrenceCount).toBe(3);
  });
});

describe('P8/P9 relation chains + branching/cycles', () => {
  const rel = (
    overrides: Partial<RelationshipRecord> & { id: string },
  ): RelationshipRecord => ({
    fromId: 'A',
    toId: 'B',
    relationType: 'SUCCESSOR_OF',
    factType: 'asserted',
    confidence: 0.9,
    ...overrides,
  });

  it('detects linear successor chains', () => {
    const { chains } = detectRelationChains(
      [
        rel({ id: 'r1', fromId: 'A', toId: 'B' }),
        rel({ id: 'r2', fromId: 'B', toId: 'C' }),
        rel({ id: 'r3', fromId: 'C', toId: 'D' }),
      ],
      2,
    );
    const linear = chains.find((chain) => chain.entityIds.length === 4);
    expect(linear).toBeDefined();
    expect(linear!.sequence).toEqual(['A', 'B', 'C', 'D']);
    expect(linear!.warnings![0]).toContain('not a claim');
  });

  it('reports branching without forcing linearization', () => {
    const { branched } = detectRelationChains(
      [
        rel({ id: 'r1', fromId: 'A', toId: 'B' }),
        rel({ id: 'r2', fromId: 'A', toId: 'C' }),
      ],
      2,
    );
    expect(branched.length).toBeGreaterThanOrEqual(1);
    expect(branched[0]!.sequence).toContain('B');
    expect(branched[0]!.sequence).toContain('C');
  });

  it('records cycles', () => {
    const { cycleCount } = detectRelationChains(
      [
        rel({ id: 'r1', fromId: 'A', toId: 'B' }),
        rel({ id: 'r2', fromId: 'B', toId: 'A' }),
      ],
      2,
    );
    expect(cycleCount).toBeGreaterThanOrEqual(1);
  });
});

describe('P12 confidence bound', () => {
  it('never exceeds the weakest required input confidence', () => {
    expect(boundedPatternConfidence([0.8, 0.5, 0.9])).toBe(0.5);
  });
  it('ignores missing (-1) inputs', () => {
    expect(boundedPatternConfidence([0.8, -1])).toBe(0.8);
  });
});
