/**
 * Source QA Remediation v0.1 — unit tests (Gates R2, R3, R6, R8).
 */
import type { RingTopology } from '../src/validation/topology';
import { describe, expect, it } from 'vitest';
import { analyzeRingTopology } from '../src/validation/topology';
import {
  classifyGeometryWarning,
  isConservativeUpgrade,
  rescoreCandidate,
  triageNameDivergence,
  triageTemporalConflict,
} from '../src/validation/remediation';
import {
  assertDerivationAllowed,
  buildEntityRecord,
  derivationBlockReason,
  isDerivationAllowed,
} from '../src/validation/types';
import type { HistoryEntity } from '../src/knowledge/types';

// ---------------------------------------------------------------------------
// Gate R2 — ring topology
// ---------------------------------------------------------------------------

const closedSquare = (): number[][] => [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];

describe('ring topology (Gate R2)', () => {
  it('passes a simple closed ring', () => {
    const t = analyzeRingTopology(closedSquare());
    expect(t.selfIntersects).toBe(false);
    expect(t.degenerate).toBe(false);
    expect(t.duplicateConsecutiveVertices).toBe(0);
  });

  it('detects a bowtie self-intersection', () => {
    const bowtie = [
      [0, 0],
      [2, 2],
      [2, 0],
      [0, 2],
      [0, 0],
    ];
    const t = analyzeRingTopology(bowtie);
    expect(t.selfIntersects).toBe(true);
    expect(t.intersectionAt).not.toBeNull();
  });

  it('counts duplicate consecutive vertices', () => {
    const ring = [
      [0, 0],
      [1, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ];
    const t = analyzeRingTopology(ring);
    expect(t.duplicateConsecutiveVertices).toBe(1);
    expect(t.selfIntersects).toBe(false);
  });

  it('marks rings with fewer than 3 distinct points degenerate', () => {
    const t = analyzeRingTopology([
      [0, 0],
      [1, 1],
      [0, 0],
    ]);
    expect(t.degenerate).toBe(true);
  });

  it('does not flag adjacent-edge touching as a crossing', () => {
    const t = analyzeRingTopology(closedSquare());
    expect(t.selfIntersects).toBe(false);
  });

  it('detects a ring that revisits one of its own vertices (self-touch)', () => {
    const touching = [
      [0, 0],
      [2, 0],
      [2, 2],
      [1, 0],
      [0, 2],
      [0, 0],
    ];
    const t = analyzeRingTopology(touching);
    expect(t.selfIntersects).toBe(true);
  });

  it('treats a duplicate-vertex kink as benign, not a crossing', () => {
    const kink = [
      [0, 0],
      [1, 0],
      [1, 0],
      [2, 1],
      [2, 3],
      [0, 3],
      [0, 0],
    ];
    const t = analyzeRingTopology(kink);
    expect(t.duplicateConsecutiveVertices).toBe(1);
    expect(t.selfIntersects).toBe(false);
  });
});

describe('geometry triage classifier (Gate R2)', () => {
  const topology = (overrides: Partial<RingTopology>): RingTopology => ({
    selfIntersects: false,
    defectKind: null,
    intersectionAt: null,
    duplicateConsecutiveVertices: 0,
    distinctVertexCount: 10,
    degenerate: false,
    ...overrides,
  });

  it('confirms real self-intersections', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'possible_self_intersection',
      ringTopologies: [
        topology({ selfIntersects: true, intersectionAt: [1, 1] }),
      ],
      withinVertexBudget: true,
    });
    expect(triage).toBe('CONFIRMED_TOPOLOGY_DEFECT');
  });

  it('marks heuristic-only deltas as false positives', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'possible_self_intersection',
      ringTopologies: [topology({})],
      withinVertexBudget: true,
    });
    expect(triage).toBe('FALSE_POSITIVE_HEURISTIC');
  });

  it('attributes deltas with redundant vertices to benign quirks', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'possible_self_intersection',
      ringTopologies: [topology({ duplicateConsecutiveVertices: 2 })],
      withinVertexBudget: true,
    });
    expect(triage).toBe('BENIGN_GEOMETRY_QUIRK');
  });

  it('requires manual review above the vertex budget', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'possible_self_intersection',
      ringTopologies: [],
      withinVertexBudget: false,
    });
    expect(triage).toBe('NEEDS_MANUAL_REVIEW');
  });

  it('classifies validator failures without crossings', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'geometry_op_failed',
      ringTopologies: [topology({})],
      withinVertexBudget: true,
      unionError: 'boom',
    });
    expect(triage).toBe('VALIDATOR_FAILURE');
  });

  it('classifies valid tiny slivers as benign', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'sliver_area',
      ringTopologies: [topology({})],
      withinVertexBudget: true,
    });
    expect(triage).toBe('BENIGN_GEOMETRY_QUIRK');
  });

  it('classifies degenerate slivers as defects', () => {
    const { triage } = classifyGeometryWarning({
      warningCode: 'sliver_area',
      ringTopologies: [topology({ degenerate: true })],
      withinVertexBudget: true,
    });
    expect(triage).toBe('CONFIRMED_TOPOLOGY_DEFECT');
  });
});

// ---------------------------------------------------------------------------
// Gate R3 — temporal triage
// ---------------------------------------------------------------------------

function entity(overrides: Partial<HistoryEntity>): HistoryEntity {
  return {
    entityId: 'ha:polity:test',
    type: 'polity',
    name: 'Test',
    aliases: [],
    wikidataId: 'Q1',
    matchStatus: 'confirmed',
    matchConfidence: 0.95,
    matchMethod: 'name+alias+type+temporal',
    matchedLabel: 'Test',
    candidates: [],
    sourceFeatureNames: ['Test'],
    firstYear: 1400,
    lastYear: 1600,
    featureCount: 3,
    ...overrides,
  };
}

describe('temporal conflict triage (Gate R3)', () => {
  it('classifies single-slice 1492 entities as dataset time semantics', () => {
    const { category } = triageTemporalConflict({
      entity: entity({ firstYear: 1492, lastYear: 1492 }),
      inception: 1000,
      dissolution: 1200,
      sliceCount: 1,
    });
    expect(category).toBe('D_DATASET_TIME_SEMANTICS');
  });

  it('classifies zero-overlap confirmed mappings as polygon suspect', () => {
    const { category } = triageTemporalConflict({
      entity: entity({ firstYear: 1800, lastYear: 1900 }),
      inception: 100,
      dissolution: 200,
      sliceCount: 3,
    });
    expect(category).toBe('E_POLYGON_SOURCE_ERROR_SUSPECTED');
  });

  it('classifies weak mappings with low overlap as mapping errors', () => {
    const { category } = triageTemporalConflict({
      entity: entity({
        matchStatus: 'probable',
        firstYear: 1500,
        lastYear: 1600,
      }),
      inception: 100,
      dissolution: 700,
      sliceCount: 2,
    });
    expect(category).toBe('A_MAPPING_ERROR');
  });

  it('classifies dissolution-side overflow as a definition difference', () => {
    const { category } = triageTemporalConflict({
      entity: entity({ firstYear: 1300, lastYear: 1600 }),
      inception: 1299,
      dissolution: 1453,
      sliceCount: 4,
    });
    expect(category).toBe('C_HISTORICAL_DEFINITION_DIFFERENCE');
  });

  it('classifies inception-side overflow as a Wikidata limitation', () => {
    const { category } = triageTemporalConflict({
      entity: entity({ firstYear: 200, lastYear: 400 }),
      inception: 330,
      dissolution: 500,
      sliceCount: 3,
    });
    expect(category).toBe('B_WIKIDATA_DATE_LIMITATION');
  });
});

// ---------------------------------------------------------------------------
// Gate R6 — divergence triage
// ---------------------------------------------------------------------------

describe('name divergence triage (Gate R6)', () => {
  it('recognizes diacritic-folding aliases', () => {
    const { category } = triageNameDivergence('Joseon', 'Joséon');
    expect(category).toBe('NORMAL_ALIAS');
  });

  it('recognizes transliteration variants', () => {
    const { category } = triageNameDivergence('Tawantinsuyu', 'Tawantinsuyus');
    expect(category).toBe('LANGUAGE_VARIANT');
  });

  it('recognizes shared-token historical variants', () => {
    const { category } = triageNameDivergence(
      'Roman Empire',
      'Western Roman Empire',
    );
    expect(category).toBe('HISTORICAL_NAME_VARIANT');
  });

  it('flags names with no linking evidence as possibly wrong', () => {
    const { category } = triageNameDivergence('Japan', 'Zzzqqq');
    expect(category).toBe('POSSIBLE_WRONG_ENTITY');
  });
});

// ---------------------------------------------------------------------------
// Gates R4.2/R4.3 — conservative upgrade rule
// ---------------------------------------------------------------------------

describe('entity resolution rescore (Gate R4)', () => {
  const closure = new Set(['Q3024330', 'Q6256']);
  const claims = {
    qid: 'Q9',
    label: 'Testland',
    description: 'a historical polity',
    aliases: ['Testland Empire'],
    p31: ['Q3024330'],
    inceptionYear: 900,
    dissolutionYear: 1500,
  };
  const target = {
    name: 'Testland',
    aliases: [],
    firstYear: 1000,
    lastYear: 1400,
  };

  it('accepts a candidate with exact name, type and temporal agreement', () => {
    const candidate = rescoreCandidate('Q9', claims, target, closure);
    expect(candidate).not.toBeNull();
    expect(candidate!.nameScore).toBeGreaterThanOrEqual(0.9);
    expect(candidate!.typeScore).toBe(1);
    expect(isConservativeUpgrade(candidate!, target)).toBe(true);
  });

  it('rejects fuzzy-name-only candidates', () => {
    const candidate = rescoreCandidate(
      'Q9',
      { ...claims, label: 'Testlandia Superstate', aliases: [] },
      target,
      closure,
    );
    expect(candidate).not.toBeNull();
    expect(isConservativeUpgrade(candidate!, target)).toBe(false);
  });

  it('rejects missing cache entries', () => {
    expect(
      rescoreCandidate('Q404', { missing: true }, target, closure),
    ).toBeNull();
    expect(rescoreCandidate('Q404', undefined, target, closure)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Gate R8 — derivation gate hardening
// ---------------------------------------------------------------------------

describe('derivation gate hardening (Gate R8)', () => {
  const sources = {
    wikidata: { status: 'VALIDATED' as const, confidence: 0.95, issues: [] },
    wikipedia: { status: 'VALIDATED' as const, confidence: 0.95, issues: [] },
    polygon: { status: 'VALIDATED' as const, confidence: 0.95, issues: [] },
    temporal: { status: 'VALIDATED' as const, confidence: 0.95, issues: [] },
    cross_source: { status: 'VALIDATED' as const, confidence: 0.9, issues: [] },
  };

  it('allows VALIDATED and reports no block reason', () => {
    const record = buildEntityRecord('ha:polity:ok', sources);
    expect(isDerivationAllowed(record)).toBe(true);
    expect(derivationBlockReason(record)).toBeNull();
    expect(() => assertDerivationAllowed(record)).not.toThrow();
  });

  it('blocks derived facts from a CONFLICT source and explains why', () => {
    const record = buildEntityRecord('ha:polity:conflict', {
      ...sources,
      temporal: { status: 'CONFLICT', confidence: 0.2, issues: [] },
    });
    expect(record.eligibility).toBe('BLOCKED');
    expect(isDerivationAllowed(record)).toBe(false);
    expect(derivationBlockReason(record)).toContain('CONFLICT');
    expect(() => assertDerivationAllowed(record)).toThrow(/Derivation blocked/);
  });

  it('blocks UNMATCHED and AMBIGUOUS with distinct reasons', () => {
    const unmatched = buildEntityRecord('ha:polity:u', {
      ...sources,
      wikidata: { status: 'UNMATCHED', confidence: 0, issues: [] },
    });
    const ambiguous = buildEntityRecord('ha:polity:a', {
      ...sources,
      wikidata: { status: 'AMBIGUOUS', confidence: 0.3, issues: [] },
    });
    expect(derivationBlockReason(unmatched)).toContain('UNMATCHED');
    expect(derivationBlockReason(ambiguous)).toContain('AMBIGUOUS');
  });

  it('recomputes eligibility after an override upgrades the source', () => {
    const before = buildEntityRecord('ha:polity:x', {
      ...sources,
      wikidata: { status: 'AMBIGUOUS', confidence: 0.3, issues: [] },
    });
    expect(before.eligibility).toBe('BLOCKED');
    // Applying the remediation override upgrades only the wikidata axis.
    const after = buildEntityRecord('ha:polity:x', {
      ...sources,
      wikidata: { status: 'PROBABLE', confidence: 0.72, issues: [] },
    });
    expect(after.eligibility).toBe('ALLOWED_WITH_WARNING');
    // Downstream confidence never exceeds the minimum source confidence.
    expect(after.propagatedConfidence).toBe(0.72);
  });

  it('propagates confidence at most min(sources) even when allowed', () => {
    const record = buildEntityRecord('ha:polity:cap', {
      ...sources,
      wikipedia: { status: 'VALIDATED', confidence: 0.5, issues: [] },
    });
    expect(record.propagatedConfidence).toBe(0.5);
  });
});
