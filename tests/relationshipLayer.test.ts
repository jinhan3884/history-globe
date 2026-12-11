/**
 * WO-K4 Historical Relationship Layer v0.1 — unit tests.
 *
 * R12 causality firewall, R13 endpoint type rules, R14 dedupe +
 * provenance aggregation, R10 confidence bound, R17 query semantics.
 */
import { describe, expect, it } from 'vitest';
import {
  assertNoCausalRelation,
  boundedConfidence,
  dedupeKey,
  dedupeRelationships,
  isForbiddenRelation,
  RELATION_VOCABULARY,
  validEndpointTypes,
  type HistoricalRelationship,
} from '../src/knowledge/relationshipLayer';

function relation(
  overrides: Partial<HistoricalRelationship>,
): HistoricalRelationship {
  return {
    id: 'rel:1',
    fromId: 'ha:polity:a',
    toId: 'ha:ext:wikidata:Q9',
    relationType: 'CAPITAL_AT',
    temporalPrecision: 'YEAR',
    factType: 'asserted',
    sourceStatus: 'VALIDATED',
    confidence: 0.9,
    reviewStatus: 'HUMAN_REVIEWED',
    provenance: [{ source: 'wikidata', sourceId: 'Q1', method: 'P36' }],
    ...overrides,
  };
}

describe('R12 causality firewall', () => {
  it('rejects every forbidden relation type', () => {
    for (const relationType of [
      'CAUSES',
      'CAUSED_BY',
      'RESULTED_IN',
      'LED_TO',
      'TRIGGERED',
      'EXPLAINS',
      'RESPONSIBLE_FOR',
    ]) {
      expect(isForbiddenRelation(relationType)).toBe(true);
    }
  });
  it('allows polymorphic causal-style aliases as forbidden (bypass names)', () => {
    expect(isForbiddenRelation('DIRECTLY_PRODUCED')).toBe(true);
    expect(isForbiddenRelation('HISTORICAL_REASON_FOR')).toBe(true);
  });
  it('assertNoCausalRelation throws on forbidden types', () => {
    expect(() => assertNoCausalRelation('RESULTED_IN')).toThrow(
      /causality firewall/i,
    );
    expect(() => assertNoCausalRelation('CAPITAL_AT')).not.toThrow();
  });
  it('whitelist relations are never flagged', () => {
    for (const type of [
      'PREDECESSOR_OF',
      'SUCCESSOR_OF',
      'CAPITAL_AT',
      'INVOLVES_ENTITY',
      'OCCURS_AT',
      'OVERLAPS_TEMPORAL_CHANGE',
    ]) {
      expect(isForbiddenRelation(type)).toBe(false);
    }
  });
});

describe('R13 endpoint type rules', () => {
  it('CAPITAL_AT requires polity->place', () => {
    const endpoints = validEndpointTypes('CAPITAL_AT');
    expect(endpoints).toMatchObject({ from: ['polity'], to: ['place'] });
  });
  it('INVOLVES_ENTITY requires event->polity', () => {
    expect(validEndpointTypes('INVOLVES_ENTITY')).toMatchObject({
      from: ['event'],
      to: ['polity'],
    });
  });
  it('OCCURS_AT requires event->place', () => {
    expect(validEndpointTypes('OCCURS_AT')).toMatchObject({
      from: ['event'],
      to: ['place'],
    });
  });
  it('PREDECESSOR_OF requires polity->polity', () => {
    expect(validEndpointTypes('PREDECESSOR_OF')).toMatchObject({
      from: ['polity'],
      to: ['polity'],
    });
  });
  it('every vocabulary entry defines its direction and causality risk false', () => {
    for (const entry of Object.values(RELATION_VOCABULARY)) {
      expect(entry.direction.length).toBeGreaterThan(0);
      expect(entry.causalityRisk).toBe(false);
    }
  });
});

describe('R14 dedupe + provenance aggregation', () => {
  it('dedupes identical (from,type,to,window) and aggregates provenance', () => {
    const { relationships, merged, provenanceAggregated } = dedupeRelationships(
      [
        relation({}),
        relation({
          id: 'rel:2',
          provenance: [{ source: 'wikidata', sourceId: 'Q2', method: 'P36' }],
        }),
      ],
    );
    expect(relationships).toHaveLength(1);
    expect(merged).toBe(1);
    expect(provenanceAggregated).toBe(1);
    expect(relationships[0]!.provenance).toHaveLength(2);
  });

  it('dedupeKey incorporates the temporal window', () => {
    expect(dedupeKey('a', 'CAPITAL_AT', 'p', 100, 200)).toBe(
      dedupeKey('a', 'CAPITAL_AT', 'p', 100, 200),
    );
    expect(dedupeKey('a', 'CAPITAL_AT', 'p', 100, 200)).not.toBe(
      dedupeKey('a', 'CAPITAL_AT', 'p', 100, 300),
    );
  });

  it('keeps distinct relations with different targets', () => {
    const { relationships } = dedupeRelationships([
      relation({}),
      relation({ id: 'rel:2', toId: 'ha:ext:wikidata:Q10' }),
    ]);
    expect(relationships).toHaveLength(2);
  });
});

describe('R10 confidence bound', () => {
  it('caps derived confidence at the weakest required input', () => {
    const confidence = boundedConfidence([0.7, 0.5], 0.5);
    expect(confidence).toBe(0.5);
    expect(boundedConfidence([0.8, 0.6], 0.9)).toBe(0.6);
  });
  it('ignores missing (-1) confidences', () => {
    expect(boundedConfidence([0.8, -1], 0.9)).toBe(0.8);
  });
});

describe('vocabulary integrity', () => {
  it('CAPITAL_OF legacy alias maps to CAPITAL_AT canonical with no duplicate', () => {
    const entry = RELATION_VOCABULARY.CAPITAL_AT;
    expect(entry.legacyAlias).toBe('CAPITAL_OF');
    expect(
      Object.values(RELATION_VOCABULARY).filter(
        (e) => e.canonicalName === 'CAPITAL_AT',
      ),
    ).toHaveLength(1);
  });
  it('PART_OF / HAS_PART are declared but not materialized in v0.1 (source-gated)', () => {
    expect(RELATION_VOCABULARY.PART_OF.sourceRequirement).toContain(
      'explicit source',
    );
  });
});
