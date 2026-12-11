/**
 * WO-K4 — Historical Relationship Layer v0.1 core.
 *
 * Source-grounded relationship materialization over Post-QA KG + WO-K3
 * events + WO-K2 temporal changes. Relationship ≠ causation: only the
 * canonical, non-causal vocabulary is emitted, and every forbidden causal
 * relation fails validation.
 *
 * Asserted relations are source-backed; the only derived relations are the
 * WO-K3 event↔temporal-change associations (deterministic, derivedFrom +
 * derivationMethod, confidence ≤ weakest input).
 *
 * Browser-pure: no file IO.
 */
import type { Provenance } from '../kg/types';

export const RELATIONSHIP_METHOD = 'history_atlas_relationship_layer_v0.1';
export const ASSOCIATION_METHOD = 'event_temporal_association_v0.1';

export type RelationshipFactType = 'asserted' | 'derived';

export type RelationType =
  | 'PREDECESSOR_OF'
  | 'SUCCESSOR_OF'
  | 'PART_OF'
  | 'HAS_PART'
  | 'CAPITAL_AT'
  | 'LOCATED_AT'
  | 'ASSOCIATED_WITH_PLACE'
  | 'INVOLVES_ENTITY'
  | 'ASSOCIATED_WITH_ENTITY'
  | 'OCCURS_AT'
  | 'OVERLAPS_TEMPORAL_CHANGE'
  | 'ASSOCIATED_WITH_TEMPORAL_CHANGE'
  | 'LOCATED_IN';

export type NodeType =
  'polity' | 'place' | 'spatial_state' | 'source' | 'event' | 'temporal_change';

export interface HistoricalRelationship {
  id: string;
  fromId: string;
  toId: string;
  relationType: RelationType;
  validAt?: number | string | null;
  validFrom?: number | string | null;
  validTo?: number | string | null;
  temporalPrecision?:
    'DAY' | 'MONTH' | 'YEAR' | 'DECADE' | 'CENTURY' | 'UNKNOWN';
  factType: RelationshipFactType;
  sourceStatus: 'VALIDATED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNKNOWN';
  confidence: number;
  reviewStatus?: string;
  derivationMethod?: string;
  derivedFrom?: string[];
  provenance: Provenance[];
  warnings?: string[];
}

export interface RelationVocabularyEntry {
  canonicalName: RelationType;
  legacyAlias: string | null;
  direction: string;
  sourceRequirement: string;
  factTypesAllowed: RelationshipFactType[];
  temporalValiditySupport: boolean;
  inverseRelation: string | null;
  causalityRisk: boolean;
}

export const RELATION_VOCABULARY: Record<
  RelationType,
  RelationVocabularyEntry
> = {
  PREDECESSOR_OF: {
    canonicalName: 'PREDECESSOR_OF',
    legacyAlias: null,
    direction: 'polity->polity',
    sourceRequirement: 'Wikidata P155 asserted claim',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: 'SUCCESSOR_OF',
    causalityRisk: false,
  },
  SUCCESSOR_OF: {
    canonicalName: 'SUCCESSOR_OF',
    legacyAlias: null,
    direction: 'polity->polity',
    sourceRequirement: 'Wikidata P1366 asserted claim',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: 'PREDECESSOR_OF',
    causalityRisk: false,
  },
  PART_OF: {
    canonicalName: 'PART_OF',
    legacyAlias: null,
    direction: 'polity->polity | place->place',
    sourceRequirement:
      'explicit source support (PARTOF/SUBJECTO values) — none in current data',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: 'HAS_PART',
    causalityRisk: false,
  },
  HAS_PART: {
    canonicalName: 'HAS_PART',
    legacyAlias: null,
    direction: 'polity->polity | place->place',
    sourceRequirement:
      'inverse of PART_OF — query-layer inverse preferred, no edge duplication',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: 'PART_OF',
    causalityRisk: false,
  },
  CAPITAL_AT: {
    canonicalName: 'CAPITAL_AT',
    legacyAlias: 'CAPITAL_OF',
    direction: 'polity->place',
    sourceRequirement: 'Wikidata P36 asserted claim',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: 'HAS_CAPITAL (query-layer only)',
    causalityRisk: false,
  },
  LOCATED_AT: {
    canonicalName: 'LOCATED_AT',
    legacyAlias: null,
    direction: 'polity->place',
    sourceRequirement: 'precise location source — v0.1 no such source',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  ASSOCIATED_WITH_PLACE: {
    canonicalName: 'ASSOCIATED_WITH_PLACE',
    legacyAlias: null,
    direction: 'polity|event->place',
    sourceRequirement:
      'evidence-supported geographic context — v0.1 not materialized',
    factTypesAllowed: ['asserted', 'derived'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  INVOLVES_ENTITY: {
    canonicalName: 'INVOLVES_ENTITY',
    legacyAlias: null,
    direction: 'event->polity',
    sourceRequirement: 'event.involvedEntities (source-grounded)',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  ASSOCIATED_WITH_ENTITY: {
    canonicalName: 'ASSOCIATED_WITH_ENTITY',
    legacyAlias: null,
    direction: 'event->polity',
    sourceRequirement:
      'weaker than INVOLVES_ENTITY — only when evidence supports',
    factTypesAllowed: ['derived'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  OCCURS_AT: {
    canonicalName: 'OCCURS_AT',
    legacyAlias: null,
    direction: 'event->place',
    sourceRequirement:
      'explicit event place in source — v0.1 no such source; never inferred from polity capital',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  OVERLAPS_TEMPORAL_CHANGE: {
    canonicalName: 'OVERLAPS_TEMPORAL_CHANGE',
    legacyAlias: null,
    direction: 'event->temporal_change',
    sourceRequirement: 'WO-K3 association (temporal + entity evidence)',
    factTypesAllowed: ['derived'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  ASSOCIATED_WITH_TEMPORAL_CHANGE: {
    canonicalName: 'ASSOCIATED_WITH_TEMPORAL_CHANGE',
    legacyAlias: null,
    direction: 'event->temporal_change',
    sourceRequirement: 'WO-K3 association (near-window evidence)',
    factTypesAllowed: ['derived'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
  LOCATED_IN: {
    canonicalName: 'LOCATED_IN',
    legacyAlias: null,
    direction: 'place->place',
    sourceRequirement: 'place hierarchy source — v0.1 no such source',
    factTypesAllowed: ['asserted'],
    temporalValiditySupport: true,
    inverseRelation: null,
    causalityRisk: false,
  },
};

const FORBIDDEN_RELATION_TYPES = new Set([
  'CAUSES',
  'CAUSED_BY',
  'RESULTED_IN',
  'LED_TO',
  'TRIGGERED',
  'EXPLAINS',
  'RESPONSIBLE_FOR',
  'DIRECTLY_PRODUCED',
  'HISTORICAL_REASON_FOR',
]);

export function isForbiddenRelation(relation: string): boolean {
  return FORBIDDEN_RELATION_TYPES.has(relation);
}

export type NodeTypeOf = 'polity' | 'place' | 'event' | 'temporal_change';

/** R13 — graph type consistency: which node types are valid endpoints per relation. */
export function validEndpointTypes(relationType: RelationType): {
  from: NodeTypeOf[];
  to: NodeTypeOf[];
} | null {
  switch (relationType) {
    case 'PREDECESSOR_OF':
    case 'SUCCESSOR_OF':
    case 'PART_OF':
    case 'HAS_PART':
      return { from: ['polity'], to: ['polity'] };
    case 'CAPITAL_AT':
    case 'LOCATED_AT':
      return { from: ['polity'], to: ['place'] };
    case 'ASSOCIATED_WITH_PLACE':
      return { from: ['polity', 'event'], to: ['place'] };
    case 'INVOLVES_ENTITY':
    case 'ASSOCIATED_WITH_ENTITY':
      return { from: ['event'], to: ['polity'] };
    case 'OCCURS_AT':
      return { from: ['event'], to: ['place'] };
    case 'OVERLAPS_TEMPORAL_CHANGE':
    case 'ASSOCIATED_WITH_TEMPORAL_CHANGE':
      return { from: ['event'], to: ['temporal_change'] };
    case 'LOCATED_IN':
      return { from: ['place'], to: ['place'] };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// R14 — deterministic dedupe + provenance aggregation
// ---------------------------------------------------------------------------

export function dedupeKey(
  fromId: string,
  relationType: RelationType,
  toId: string,
  validFrom: number | string | null | undefined,
  validTo: number | string | null | undefined,
): string {
  return `${fromId}|${relationType}|${toId}|${validFrom ?? ''}|${validTo ?? ''}`;
}

export interface DedupeResult {
  relationships: HistoricalRelationship[];
  merged: number;
  provenanceAggregated: number;
}

/** Merges relations sharing a dedupe key; provenance is aggregated, confidence
 * is the max (source-identical facts), and a warning records the merge. */
export function dedupeRelationships(
  relationships: HistoricalRelationship[],
): DedupeResult {
  const byKey = new Map<string, HistoricalRelationship>();
  let merged = 0;
  let provenanceAggregated = 0;
  for (const relation of relationships) {
    const key = dedupeKey(
      relation.fromId,
      relation.relationType,
      relation.toId,
      relation.validFrom,
      relation.validTo,
    );
    const existing = byKey.get(key);
    if (existing) {
      merged += 1;
      existing.provenance = aggregateProvenance([
        ...existing.provenance,
        ...relation.provenance,
      ]);
      existing.confidence = Math.max(existing.confidence, relation.confidence);
      existing.warnings = [
        ...(existing.warnings ?? []),
        'duplicate relation merged (dedupe)',
      ];
      provenanceAggregated += 1;
      continue;
    }
    byKey.set(key, relation);
  }
  return {
    relationships: [...byKey.values()].sort((a, b) => a.id.localeCompare(b.id)),
    merged,
    provenanceAggregated,
  };
}

function aggregateProvenance(provenance: Provenance[]): Provenance[] {
  const seen = new Set<string>();
  const out: Provenance[] = [];
  for (const p of provenance) {
    const key = `${p.source}|${p.sourceId ?? ''}|${p.method ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------------------
// R10/R12 — confidence + causality firewall validation helpers
// ---------------------------------------------------------------------------

export function boundedConfidence(
  requiredConfidences: number[],
  sourceCap: number,
): number {
  return Math.min(sourceCap, ...requiredConfidences.filter((c) => c >= 0));
}

export function assertNoCausalRelation(relationType: string): void {
  if (isForbiddenRelation(relationType)) {
    throw new Error(
      `Causality firewall: relation type ${relationType} is forbidden`,
    );
  }
}
