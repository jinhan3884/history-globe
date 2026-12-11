/**
 * WO-K3 Historical Event Layer v0.1 — unit tests.
 *
 * E1 candidate extraction, E2/E3 normalization + IDs, E6 temporal window,
 * E8 association score, E9 causality firewall, E13 confidence.
 */
import { describe, expect, it } from 'vitest';
import {
  associationConfidence,
  associationScore,
  EVENT_ASSOCIATION_METHOD,
  extractEventCandidates,
  hashString,
  isForbiddenRelation,
  normalizeCandidates,
  temporalOverlapScore,
  type EventCandidate,
  type HistoricalEvent,
  type TemporalChangeWindow,
} from '../src/knowledge/eventLayer';

const knowledgeEntry = {
  entityId: 'ha:polity:a',
  wikidataId: 'Q1',
  label: 'Polity A',
  inception: '100 CE',
  dissolution: '500 CE',
  capitals: [{ label: 'C1', wikidataId: 'Q9' }],
  predecessors: [{ label: 'Old A', wikidataId: 'Q8' }],
  successors: [{ label: 'New A', wikidataId: 'Q10' }],
  provenance: { wikidataFetchedAt: '2026-01-01T00:00:00.000Z' },
};

const change: TemporalChangeWindow = {
  id: 'tchange:pair:a:200',
  polityId: 'ha:polity:a',
  fromTime: 200,
  toTime: 250,
  confidence: 0.8,
  changeType: 'EXPANSION',
};

describe('E1 candidate extraction', () => {
  it('extracts FOUNDATION/DISSOLUTION/SUCCESSION/CAPITAL_CHANGE from dated knowledge', () => {
    const { candidates } = extractEventCandidates(
      [knowledgeEntry],
      new Map([['ha:polity:a', 'VALIDATED']]),
      { generatedAt: '', haIdSeed: 'test' },
    );
    const types = candidates.map((c) => c.eventType);
    expect(types).toContain('FOUNDATION');
    expect(types).toContain('DISSOLUTION');
    expect(types).toContain('SUCCESSION');
    expect(types).toContain('CAPITAL_CHANGE');
    expect(candidates.every((c) => c.provenance.length > 0)).toBe(true);
    expect(candidates.every((c) => c.time !== null)).toBe(true);
  });

  it('does not invent events for missing dates', () => {
    const { candidates } = extractEventCandidates(
      [
        {
          ...knowledgeEntry,
          inception: null,
          dissolution: null,
          capitals: [],
          predecessors: [],
          successors: [],
        },
      ],
      new Map(),
      { generatedAt: '', haIdSeed: 'test' },
    );
    expect(candidates).toHaveLength(0);
  });

  it('blocks succession without a dated dissolution (E12 safety)', () => {
    const { candidates } = extractEventCandidates(
      [{ ...knowledgeEntry, dissolution: null }],
      new Map([['ha:polity:a', 'VALIDATED']]),
      { generatedAt: '', haIdSeed: 'test' },
    );
    expect(candidates.filter((c) => c.eventType === 'SUCCESSION')).toHaveLength(
      0,
    );
  });

  it('assigns ambiguous entities AMBIGUOUS source status', () => {
    const { candidates } = extractEventCandidates(
      [knowledgeEntry],
      new Map([['ha:polity:a', 'AMBIGUOUS']]),
      { generatedAt: '', haIdSeed: 'test' },
    );
    expect(candidates[0]!.sourceStatus).toBe('AMBIGUOUS');
  });
});

describe('E2/E3 normalization', () => {
  const candidate: EventCandidate = {
    source: 'inception',
    entityId: 'ha:polity:a',
    entityName: 'A',
    qid: 'Q1',
    label: 'Foundation of A',
    eventType: 'FOUNDATION',
    time: 100,
    temporalPrecision: 'YEAR',
    mergeKey: 'foundation:Q1:100',
    sourceStatus: 'VALIDATED',
    sourceConfidence: 0.9,
    provenance: [
      { source: 'wikidata', sourceId: 'Q1', method: 'wbgetentities' },
    ],
  };

  it('produces deterministic History Atlas event IDs (not QIDs)', () => {
    const { events } = normalizeCandidates([candidate], 'test-seed');
    expect(events[0]!.id).toMatch(/^ha:event:/);
    expect(events[0]!.id).not.toContain('Q1');
    const again = normalizeCandidates([candidate], 'test-seed');
    expect(again.events[0]!.id).toBe(events[0]!.id);
  });

  it('merges identical merge keys deterministically', () => {
    const { events, merged } = normalizeCandidates(
      [candidate, { ...candidate }],
      'test-seed',
    );
    expect(events).toHaveLength(1);
    expect(merged).toBe(1);
  });

  it('keeps factType asserted on events', () => {
    const { events } = normalizeCandidates([candidate], 'seed');
    expect(events[0]!.factType).toBe('asserted');
  });
});

describe('E6 temporal window matching', () => {
  const event: HistoricalEvent = {
    id: 'ha:event:x',
    label: 'E',
    eventType: 'WAR',
    startTime: 220,
    endTime: 230,
    temporalPrecision: 'YEAR',
    involvedEntities: ['ha:polity:a'],
    sourceStatus: 'VALIDATED',
    confidence: 0.9,
    factType: 'asserted',
    provenance: [{ source: 'wikidata' }],
  };

  it('detects overlap within the precision-padded window', () => {
    const result = temporalOverlapScore(event, change);
    expect(result.overlaps).toBe(true);
    expect(result.score).toBeGreaterThan(0);
  });

  it('applies a precision penalty for coarse precision', () => {
    const coarse = temporalOverlapScore(
      { ...event, temporalPrecision: 'CENTURY' },
      change,
    );
    expect(coarse.precisionPenalty).toBeLessThan(
      temporalOverlapScore(event, change).precisionPenalty,
    );
  });

  it('does not overlap distant events', () => {
    const result = temporalOverlapScore(
      { ...event, startTime: -1000, endTime: -900 },
      change,
    );
    expect(result.overlaps).toBe(false);
    expect(result.score).toBe(0);
  });
});

describe('E8 association score + E13 confidence', () => {
  const event: HistoricalEvent = {
    id: 'ha:event:x',
    label: 'E',
    eventType: 'WAR',
    startTime: 220,
    endTime: 230,
    temporalPrecision: 'YEAR',
    involvedEntities: ['ha:polity:a'],
    sourceStatus: 'VALIDATED',
    confidence: 0.9,
    factType: 'asserted',
    provenance: [{ source: 'wikidata' }],
  };

  it('scores with entity overlap and temporal evidence', () => {
    const temporal = temporalOverlapScore(event, change);
    const score = associationScore(event, change, temporal, true, undefined);
    expect(score.score).toBeGreaterThan(0);
    expect(score.entityScore).toBe(1);
  });

  it('zero score without entity overlap', () => {
    const temporal = temporalOverlapScore(event, change);
    const score = associationScore(event, change, temporal, false, undefined);
    expect(score.score).toBe(0);
  });

  it('never exceeds min(event, change) confidence', () => {
    const temporal = temporalOverlapScore(event, change);
    const score = associationScore(event, change, temporal, true, undefined);
    const confidence = associationConfidence(event, change, score.score);
    expect(confidence).toBeLessThanOrEqual(
      Math.min(event.confidence, change.confidence),
    );
  });
});

describe('E9 causality firewall', () => {
  it('rejects every forbidden causal relation', () => {
    for (const relation of [
      'CAUSES',
      'CAUSED_BY',
      'RESULTED_IN',
      'LED_TO',
      'TRIGGERED',
      'EXPLAINS',
    ]) {
      expect(isForbiddenRelation(relation)).toBe(true);
    }
  });
  it('allows the whitelist relations', () => {
    expect(isForbiddenRelation('OVERLAPS_TEMPORAL_CHANGE')).toBe(false);
    expect(isForbiddenRelation('ASSOCIATED_WITH_TEMPORAL_CHANGE')).toBe(false);
  });
  it('pins the derivation method constant', () => {
    expect(EVENT_ASSOCIATION_METHOD).toBe('event_temporal_association_v0.1');
  });
});

describe('deterministic hash', () => {
  it('is deterministic and stable', () => {
    expect(hashString('a|b')).toBe(hashString('a|b'));
    expect(hashString('a|b')).toMatch(/^[0-9a-f]{8}$/);
  });
});
