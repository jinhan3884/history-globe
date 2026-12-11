/**
 * Source QA Remediation v0.1 — triage classifiers + conservative entity
 * resolution re-scoring (Gates R2–R6).
 *
 * Everything here is machine-assisted evidence generation. Nothing in this
 * module is "manually validated"; human review is a separate step that
 * consumes these artifacts.
 */
import { scoreCandidate } from '../knowledge/matchScore';
import type { CandidateClaims, MatchTarget } from '../knowledge/matchScore';
import type { HistoryEntity } from '../knowledge/types';
import type { RingTopology } from './topology';
import { nameKey } from '../knowledge/slug';

// ---------------------------------------------------------------------------
// Gate R2 — geometry triage
// ---------------------------------------------------------------------------

export type GeometryTriageClass =
  | 'FALSE_POSITIVE_HEURISTIC'
  | 'BENIGN_GEOMETRY_QUIRK'
  | 'CONFIRMED_TOPOLOGY_DEFECT'
  | 'NEEDS_MANUAL_REVIEW'
  | 'VALIDATOR_FAILURE';

export interface GeometryTriageInput {
  warningCode:
    'possible_self_intersection' | 'sliver_area' | 'geometry_op_failed';
  ringTopologies: RingTopology[];
  withinVertexBudget: boolean;
  unionError?: string | null;
}

export function classifyGeometryWarning(input: GeometryTriageInput): {
  triage: GeometryTriageClass;
  reason: string;
} {
  const { warningCode, ringTopologies, withinVertexBudget, unionError } = input;

  if (warningCode === 'geometry_op_failed') {
    // Exact topology checks still ran; a real crossing wins.
    if (ringTopologies.some((t) => t.selfIntersects)) {
      return {
        triage: 'CONFIRMED_TOPOLOGY_DEFECT',
        reason: 'union failed, but exact ring self-intersection found',
      };
    }
    if (ringTopologies.some((t) => t.degenerate)) {
      return {
        triage: 'CONFIRMED_TOPOLOGY_DEFECT',
        reason: 'union failed and a ring is degenerate (< 3 distinct points)',
      };
    }
    return {
      triage: 'VALIDATOR_FAILURE',
      reason: `polygon-clipping threw: ${unionError ?? 'unknown error'}`,
    };
  }

  if (warningCode === 'sliver_area') {
    const degenerate = ringTopologies.some((t) => t.degenerate);
    if (degenerate) {
      return {
        triage: 'CONFIRMED_TOPOLOGY_DEFECT',
        reason: 'sliver ring has fewer than 3 distinct points',
      };
    }
    return {
      triage: 'BENIGN_GEOMETRY_QUIRK',
      reason: 'topologically valid tiny ring; harmless for rendering',
    };
  }

  // possible_self_intersection: the exact test decides.
  if (!withinVertexBudget) {
    return {
      triage: 'NEEDS_MANUAL_REVIEW',
      reason: 'geometry above the exact-check vertex budget',
    };
  }
  if (ringTopologies.some((t) => t.selfIntersects)) {
    const at = ringTopologies.find((t) => t.selfIntersects)!.intersectionAt;
    return {
      triage: 'CONFIRMED_TOPOLOGY_DEFECT',
      reason: `exact ring self-intersection at [${at?.[0]?.toFixed(4)}, ${at?.[1]?.toFixed(4)}]`,
    };
  }
  const quirky = ringTopologies.some(
    (t) => t.degenerate || t.duplicateConsecutiveVertices > 0,
  );
  if (quirky) {
    return {
      triage: 'BENIGN_GEOMETRY_QUIRK',
      reason:
        'no crossing; redundant/degenerate vertices explain the union vertex delta',
    };
  }
  return {
    triage: 'FALSE_POSITIVE_HEURISTIC',
    reason:
      'no crossing and no vertex pathology; union normalization delta is a false positive',
  };
}

// ---------------------------------------------------------------------------
// Gate R3 — temporal conflict triage
// ---------------------------------------------------------------------------

export type TemporalConflictCategory =
  | 'A_MAPPING_ERROR'
  | 'B_WIKIDATA_DATE_LIMITATION'
  | 'C_HISTORICAL_DEFINITION_DIFFERENCE'
  | 'D_DATASET_TIME_SEMANTICS'
  | 'E_POLYGON_SOURCE_ERROR_SUSPECTED'
  | 'F_UNRESOLVED';

export interface TemporalConflictInput {
  entity: HistoryEntity;
  inception: number | null;
  dissolution: number | null;
  /** Number of dataset slices the entity appears in. */
  sliceCount: number;
}

export function triageTemporalConflict(input: TemporalConflictInput): {
  category: TemporalConflictCategory;
  reason: string;
} {
  const { entity, inception, dissolution, sliceCount } = input;
  const spanStart = entity.firstYear;
  const spanEnd = entity.lastYear;

  // Lifespan overlap (null when either Wikidata bound is missing).
  const overlap =
    inception === null || dissolution === null
      ? null
      : Math.max(
          0,
          Math.min(spanEnd, dissolution) - Math.max(spanStart, inception),
        );
  const spanLength = Math.max(1, spanEnd - spanStart);
  const overlapRatio = overlap === null ? null : overlap / spanLength;

  // Known dataset semantics: the 1492 slice is an ethnographic snapshot of
  // pre-Columbian polities that Wikidata often dates differently or not at all.
  if (sliceCount <= 1 && (spanStart === 1492 || spanEnd === 1492)) {
    return {
      category: 'D_DATASET_TIME_SEMANTICS',
      reason:
        'entity appears only in the 1492 ethnographic snapshot slice; Wikidata dating rules do not apply cleanly',
    };
  }

  const weakMatch = entity.matchStatus !== 'confirmed';

  // Zero overlap with a confirmed mapping: polygon presence itself suspect.
  if (overlapRatio === 0 && !weakMatch) {
    return {
      category: 'E_POLYGON_SOURCE_ERROR_SUSPECTED',
      reason:
        'confirmed mapping but zero lifespan overlap — polygon presence suspect',
    };
  }
  // Weak mapping with low overlap: the mapping, not the data, is suspect.
  if (weakMatch && overlapRatio !== null && overlapRatio < 0.5) {
    return {
      category: 'A_MAPPING_ERROR',
      reason: `non-confirmed match with <50% lifespan overlap (ratio ${overlapRatio.toFixed(2)}) — mapping suspect`,
    };
  }
  // Confirmed mapping continuing past formal dissolution: the dominant
  // de facto-continuation pattern (successors inherit the polygon set).
  if (dissolution !== null && spanEnd > dissolution) {
    return {
      category: 'C_HISTORICAL_DEFINITION_DIFFERENCE',
      reason: `dataset continues ${spanEnd - dissolution}y past formal dissolution (de facto continuation pattern)`,
    };
  }
  // Inception-side overflow: Wikidata inception precision is often coarser
  // than the dataset (founding dates disputed / phased formation).
  if (inception !== null && spanStart < inception) {
    return {
      category: 'B_WIKIDATA_DATE_LIMITATION',
      reason: `dataset starts ${inception - spanStart}y before Wikidata inception — inception precision limitation`,
    };
  }

  return {
    category: 'F_UNRESOLVED',
    reason:
      'overlap pattern matches none of the mechanical rules; human review required',
  };
}

// ---------------------------------------------------------------------------
// Gate R6 — name/label divergence triage
// ---------------------------------------------------------------------------

export type DivergenceCategory =
  | 'NORMAL_ALIAS'
  | 'LANGUAGE_VARIANT'
  | 'HISTORICAL_NAME_VARIANT'
  | 'ABBREVIATION'
  | 'POSSIBLE_WRONG_ENTITY'
  | 'UNKNOWN';

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function tokens(value: string): Set<string> {
  return new Set(
    stripDiacritics(value)
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length > 2),
  );
}

export function triageNameDivergence(
  entityName: string,
  label: string,
): {
  category: DivergenceCategory;
  reason: string;
} {
  const asciiName = stripDiacritics(entityName);
  const asciiLabel = stripDiacritics(label);
  if (asciiName.toLowerCase() === asciiLabel.toLowerCase()) {
    return {
      category: 'NORMAL_ALIAS',
      reason: 'identical after diacritic folding',
    };
  }

  const nameTokens = tokens(entityName);
  const labelTokens = tokens(label);
  const overlap = [...nameTokens].filter((t) => labelTokens.has(t));
  // Shared significant tokens are strong evidence, checked before fuzzy
  // bigram similarity (which long shared names can trigger spuriously).
  if (overlap.length > 0) {
    return {
      category: 'HISTORICAL_NAME_VARIANT',
      reason: `shared significant token(s): ${overlap.join(', ')}`,
    };
  }

  // Transliteration: high bigram similarity with no exact token match.
  const bigrams = (s: string): Set<string> => {
    const set = new Set<string>();
    const clean = stripDiacritics(s).toLowerCase();
    for (let i = 0; i < clean.length - 2; i += 1)
      set.add(clean.slice(i, i + 2));
    return set;
  };
  const bg = bigrams(entityName);
  const bg2 = bigrams(label);
  const shared = [...bg].filter((b) => bg2.has(b)).length;
  const bigramSimilarity =
    bg.size === 0 ? 0 : shared / Math.min(bg.size, bg2.size);
  if (bigramSimilarity > 0.7) {
    return {
      category: 'LANGUAGE_VARIANT',
      reason: `bigram similarity ${(bigramSimilarity * 100).toFixed(0)}% — transliteration/romanization variant`,
    };
  }

  const shorter = asciiLabel.length < asciiName.length ? asciiLabel : asciiName;
  const longer = shorter === asciiLabel ? asciiName : asciiLabel;
  if (
    longer.toLowerCase().startsWith(shorter.toLowerCase()) &&
    shorter.length >= 3
  ) {
    return {
      category: 'ABBREVIATION',
      reason: 'one name is a prefix/abbreviation of the other',
    };
  }

  return {
    category: 'POSSIBLE_WRONG_ENTITY',
    reason: 'no token or bigram evidence linking the two names',
  };
}

// ---------------------------------------------------------------------------
// Gates R4.2/R4.3 — conservative entity resolution re-scoring (offline)
// ---------------------------------------------------------------------------

export interface EntityCacheEntry {
  missing?: boolean;
  label?: string | null;
  description?: string | null;
  aliases?: string[];
  p31?: string[];
  inceptionYear?: number | null;
  dissolutionYear?: number | null;
  enwikiTitle?: string | null;
}

export interface SearchResultLike {
  qid: string;
  label: string | null;
  description: string | null;
}

export interface ResolutionCandidate {
  claims: CandidateClaims;
  nameScore: number;
  typeScore: number;
  temporalScore: number;
  score: number;
}

/** Re-scores one cached QID against a target using the production scorer. */
export function rescoreCandidate(
  qid: string,
  cacheEntry: EntityCacheEntry | undefined,
  target: MatchTarget,
  polityTypeClosure: ReadonlySet<string>,
): ResolutionCandidate | null {
  if (!cacheEntry || cacheEntry.missing) return null;
  const claims: CandidateClaims = {
    qid,
    label: cacheEntry.label ?? null,
    description: cacheEntry.description ?? null,
    aliases: cacheEntry.aliases ?? [],
    p31: cacheEntry.p31 ?? [],
    inceptionYear: cacheEntry.inceptionYear ?? null,
    dissolutionYear: cacheEntry.dissolutionYear ?? null,
  };
  const scored = scoreCandidate(claims, target, polityTypeClosure);
  return {
    claims,
    nameScore: scored.nameScore,
    typeScore: scored.typeScore,
    temporalScore: scored.temporalScore,
    score: scored.score,
  };
}

/**
 * Conservative acceptance rule (accuracy > coverage). An upgrade candidate
 * must match by exact/alias name, carry a real polity type, and agree
 * temporally. Fuzzy name score alone never qualifies.
 */
export function isConservativeUpgrade(
  candidate: ResolutionCandidate,
  target: MatchTarget,
): boolean {
  const exactName =
    nameKey(candidate.claims.label ?? '') === nameKey(target.name) ||
    candidate.claims.aliases.some((a) => nameKey(a) === nameKey(target.name));
  return (
    exactName &&
    candidate.nameScore >= 0.9 &&
    candidate.typeScore >= 0.6 &&
    candidate.temporalScore >= 0.5 &&
    candidate.score >= 0.65
  );
}

/** Evidence-only review record for a confirmed/probable mapping (R4.1). */
export interface MappingEvidence {
  entityId: string;
  name: string;
  qid: string | null;
  matchStatus: string;
  matchConfidence: number | null;
  wikidataLabel: string | null;
  description: string | null;
  inception: number | null;
  dissolution: number | null;
  datasetSpan: [number, number];
  lifespanOverlapRatio: number | null;
  temporalAgrees: boolean;
  typeSignalInMethod: boolean;
  enwikiTitle: string | null;
  /** Machine suspicion flag — NOT a human verdict. */
  suspicion: 'NONE' | 'TEMPORAL_MISMATCH' | 'WEAK_TYPE_SIGNAL' | 'BOTH';
}

export function collectMappingEvidence(
  entity: HistoryEntity,
  cache: Record<string, EntityCacheEntry>,
): MappingEvidence {
  const cacheEntry = entity.wikidataId ? cache[entity.wikidataId] : undefined;
  const inception = cacheEntry?.inceptionYear ?? null;
  const dissolution = cacheEntry?.dissolutionYear ?? null;
  const spanLength = Math.max(1, entity.lastYear - entity.firstYear);
  const overlap =
    inception !== null && dissolution !== null
      ? Math.max(
          0,
          Math.min(entity.lastYear, dissolution) -
            Math.max(entity.firstYear, inception),
        ) / spanLength
      : null;
  const temporalAgrees = overlap === null ? true : overlap > 0;
  const typeSignalInMethod =
    (entity.matchMethod ?? '').includes('type') ||
    entity.matchMethod === 'manual-override';
  let suspicion: MappingEvidence['suspicion'] = 'NONE';
  if (!temporalAgrees && !typeSignalInMethod) suspicion = 'BOTH';
  else if (!temporalAgrees) suspicion = 'TEMPORAL_MISMATCH';
  else if (!typeSignalInMethod && entity.matchStatus === 'confirmed')
    suspicion = 'WEAK_TYPE_SIGNAL';
  return {
    entityId: entity.entityId,
    name: entity.name,
    qid: entity.wikidataId,
    matchStatus: entity.matchStatus,
    matchConfidence: entity.matchConfidence,
    wikidataLabel: cacheEntry?.label ?? null,
    description: cacheEntry?.description ?? null,
    inception,
    dissolution,
    datasetSpan: [entity.firstYear, entity.lastYear],
    lifespanOverlapRatio: overlap,
    temporalAgrees,
    typeSignalInMethod,
    enwikiTitle: cacheEntry?.enwikiTitle ?? null,
    suspicion,
  };
}
