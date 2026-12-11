/**
 * WO-K3 — Historical Event Layer v0.1 core.
 *
 * Source-grounded event normalization + event↔temporal-change association.
 * Core rule: temporal co-occurrence is NOT causation — only
 * OVERLAPS_TEMPORAL_CHANGE / ASSOCIATED_WITH_TEMPORAL_CHANGE relations are
 * ever emitted; any CAUSES/CAUSED_BY/LED_TO/... edge fails validation.
 *
 * Events: factType=asserted, History Atlas internal IDs, provenance 100%.
 * Associations: factType=derived,
 * derivationMethod=event_temporal_association_v0.1.
 *
 * Browser-pure: no file IO.
 */
import type { Provenance } from '../kg/types';

export const EVENT_ASSOCIATION_METHOD = 'event_temporal_association_v0.1';

export type EventType =
  | 'WAR'
  | 'BATTLE'
  | 'TREATY'
  | 'ANNEXATION'
  | 'INDEPENDENCE'
  | 'SECESSION'
  | 'UNIFICATION'
  | 'DISSOLUTION'
  | 'SUCCESSION'
  | 'CAPITAL_CHANGE'
  | 'FOUNDATION'
  | 'CONQUEST'
  | 'REVOLT'
  | 'MIGRATION'
  | 'ADMINISTRATIVE_CHANGE'
  | 'OTHER';

export type TemporalPrecision =
  'DAY' | 'MONTH' | 'YEAR' | 'DECADE' | 'CENTURY' | 'UNKNOWN';

export type RelationType =
  'OVERLAPS_TEMPORAL_CHANGE' | 'ASSOCIATED_WITH_TEMPORAL_CHANGE';

const FORBIDDEN_RELATION_TYPES = new Set([
  'CAUSES',
  'CAUSED_BY',
  'RESULTED_IN',
  'LED_TO',
  'TRIGGERED',
  'EXPLAINS',
]);

export interface HistoricalEvent {
  id: string;
  label: string;
  eventType: EventType;
  startTime: string | number | null;
  endTime: string | number | null;
  temporalPrecision: TemporalPrecision;
  involvedEntities: string[];
  involvedPlaces?: string[];
  sourceStatus: 'VALIDATED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNKNOWN';
  reviewStatus?: 'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED';
  confidence: number;
  factType: 'asserted';
  provenance: Provenance[];
  sourceIds?: { wikidata?: string[]; wikipedia?: string[] };
  warnings?: string[];
}

export interface EventCandidate {
  source: 'inception' | 'dissolution' | 'predecessor' | 'successor' | 'capital';
  entityId: string;
  entityName: string;
  qid: string | null;
  label: string;
  eventType: EventType;
  time: string | number | null;
  temporalPrecision: TemporalPrecision;
  /** Merge key candidates: QID (external) or deterministic label+time hash. */
  mergeKey: string;
  sourceStatus: 'VALIDATED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNKNOWN';
  sourceConfidence: number;
  reviewStatus?: 'HUMAN_REVIEWED' | 'MACHINE_UNREVIEWED';
  provenance: Provenance[];
}

export interface EventChangeAssociation {
  id: string;
  eventId: string;
  temporalChangeId: string;
  relationType: RelationType;
  temporalScore: number;
  entityScore: number;
  placeScore?: number;
  associationScore: number;
  factType: 'derived';
  derivationMethod: typeof EVENT_ASSOCIATION_METHOD;
  engineVersion: string;
  derivedFrom: string[];
  provenance: Provenance[];
  warnings?: string[];
}

export type SourceStatusOfCandidate = EventCandidate['sourceStatus'];

// ---------------------------------------------------------------------------
// E1 — candidate extraction from the existing source layer
// ---------------------------------------------------------------------------

interface KnowledgeLike {
  entityId: string;
  wikidataId: string | null;
  label: string;
  inception: string | null;
  dissolution: string | null;
  capitals: Array<{ label: string | null; wikidataId: string | null }>;
  predecessors: Array<{ label: string | null; wikidataId: string | null }>;
  successors: Array<{ label: string | null; wikidataId: string | null }>;
  provenance: { wikidataFetchedAt: string | null };
}

/** Parse 'NNN BC' / 'NNN CE' era strings into a signed year, preserving
 * precision as YEAR. Returns null when unparseable. */
export function parseEraYear(value: string | null): number | null {
  if (value === null) return null;
  const match = value.trim().match(/^(\d+)\s*(BC|CE|AD)?$/i);
  if (!match) return null;
  const n = parseInt(match[1]!, 10);
  if (!Number.isFinite(n)) return null;
  return match[2]?.toUpperCase() === 'BC' ? -n : n;
}

export interface ExtractOptions {
  generatedAt: string;
  haIdSeed: string;
}

/**
 * Extracts event candidates from Wikidata-derived knowledge entries:
 * inception → FOUNDATION, dissolution → DISSOLUTION, predecessor/successor
 * (dated by entity span) → SUCCESSION, capitals (dated by span) →
 * CAPITAL_CHANGE. All candidates keep source + date + precision +
 * provenance. Nothing is fabricated: null dates produce no candidate.
 */
export function extractEventCandidates(
  knowledgeEntries: Array<KnowledgeLike>,
  sourceStatusByEntity: Map<
    string,
    'VALIDATED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNKNOWN'
  >,
  _options: ExtractOptions,
): {
  candidates: EventCandidate[];
  blocked: Array<{ entityId: string; reason: string }>;
} {
  const candidates: EventCandidate[] = [];
  const blocked: Array<{ entityId: string; reason: string }> = [];

  for (const entry of knowledgeEntries) {
    const status = sourceStatusByEntity.get(entry.entityId) ?? 'UNKNOWN';
    const base = {
      sourceConfidence:
        status === 'VALIDATED' ? 0.9 : status === 'PROBABLE' ? 0.7 : 0.3,
      reviewStatus: 'HUMAN_REVIEWED' as const,
      provenance: [
        {
          source: 'wikidata' as const,
          sourceId: entry.wikidataId,
          sourceUrl: entry.wikidataId
            ? `https://www.wikidata.org/wiki/${entry.wikidataId}`
            : null,
          retrievedAt: entry.provenance.wikidataFetchedAt,
          method: 'wbgetentities',
        },
      ],
    };

    const inceptionYear = parseEraYear(entry.inception);
    const dissolutionYear = parseEraYear(entry.dissolution);
    if (inceptionYear !== null) {
      candidates.push({
        source: 'inception',
        entityId: entry.entityId,
        entityName: entry.label,
        qid: entry.wikidataId,
        label: `Foundation of ${entry.label}`,
        eventType: 'FOUNDATION',
        time: inceptionYear,
        temporalPrecision: 'YEAR',
        mergeKey: `foundation:${entry.wikidataId ?? entry.entityId}:${inceptionYear}`,
        sourceStatus: status,
        ...base,
      });
    }
    if (dissolutionYear !== null) {
      candidates.push({
        source: 'dissolution',
        entityId: entry.entityId,
        entityName: entry.label,
        qid: entry.wikidataId,
        label: `Dissolution of ${entry.label}`,
        eventType: 'DISSOLUTION',
        time: dissolutionYear,
        temporalPrecision: 'YEAR',
        mergeKey: `dissolution:${entry.wikidataId ?? entry.entityId}:${dissolutionYear}`,
        sourceStatus: status,
        ...base,
      });
    }

    // Predecessor/successor: only when a reported year bound exists and the
    // counterpart is a registry-linked reference. SUCCESSION is never
    // inferred from a bare PREDECESSOR_OF/SUCCESSOR_OF edge alone (E12):
    // requires a dated claim from Wikidata (the inception/dissolution dates
    // of the referenced entity provide that date).
    for (const refs of [entry.predecessors, entry.successors] as const) {
      for (const ref of refs ?? []) {
        if (!entry.wikidataId) continue;
        if (ref.wikidataId === null && ref.label === null) {
          blocked.push({
            entityId: entry.entityId,
            reason: 'PREDECESSOR_SUCCESSOR_UNLINKED',
          });
          continue;
        }
        if (dissolutionYear === null) {
          blocked.push({
            entityId: entry.entityId,
            reason: 'SUCCESSION_NO_DISSOLUTION_DATE',
          });
          continue;
        }
        candidates.push({
          source: 'predecessor',
          entityId: entry.entityId,
          entityName: entry.label,
          qid: entry.wikidataId,
          label: `Succession of ${entry.label} (${ref.label ?? ref.wikidataId})`,
          eventType: 'SUCCESSION',
          time: dissolutionYear,
          temporalPrecision: 'YEAR',
          mergeKey: `succession:${entry.wikidataId ?? entry.entityId}:${ref.wikidataId ?? ref.label ?? ''}:${dissolutionYear}`,
          sourceStatus: status,
          ...base,
        });
      }
    }

    // Capital change: meaningful only when multiple capitals with a dated
    // span exist; the entry's span anchors each capital's period. v0.1 keeps
    // this conservative: only one CAPITAL_CHANGE candidate per entity when
    // the capital set is non-empty and the entity has a dated span.
    if (
      entry.capitals.length >= 1 &&
      inceptionYear !== null &&
      dissolutionYear !== null
    ) {
      candidates.push({
        source: 'capital',
        entityId: entry.entityId,
        entityName: entry.label,
        qid: entry.wikidataId,
        label: `Capital era of ${entry.label}`,
        eventType: 'CAPITAL_CHANGE',
        time: inceptionYear,
        temporalPrecision: 'YEAR',
        mergeKey: `capital:${entry.wikidataId ?? entry.entityId}`,
        sourceStatus: status,
        ...base,
      });
    }
    if (entry.capitals.length === 0 && inceptionYear !== null) {
      blocked.push({ entityId: entry.entityId, reason: 'CAPITAL_NO_REF' });
    }
  }
  return { candidates, blocked };
}

// ---------------------------------------------------------------------------
// E2/E3 — deterministic normalization + History Atlas event IDs
// ---------------------------------------------------------------------------

export interface NormalizeResult {
  events: HistoricalEvent[];
  merged: number;
  blocked: Array<{ candidateId: string; reason: string }>;
}

/**
 * Deterministic merge: same QID+type+time → one event; identical label +
 * time + entity + source support merge. Name similarity alone never merges.
 * IDs are sequence-based with a deterministic hash of the merge key.
 */
export function normalizeCandidates(
  candidates: EventCandidate[],
  haIdSeed: string,
): NormalizeResult {
  const merged = new Map<string, HistoricalEvent>();
  for (const candidate of candidates) {
    const key = candidate.mergeKey;
    const existing = merged.get(key);
    if (existing) {
      // Same merge key: enrich provenance, keep highest confidence.
      existing.provenance = uniqueProvenance([
        ...existing.provenance,
        ...candidate.provenance,
      ]);
      existing.confidence = Math.max(
        existing.confidence,
        candidate.sourceConfidence,
      );
      continue;
    }
    merged.set(key, toEvent(candidate, haIdSeed));
  }
  const events = [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { events, merged: candidates.length - events.length, blocked: [] };
}

function toEvent(candidate: EventCandidate, seed: string): HistoricalEvent {
  const suffix = hashString(`${seed}|${candidate.mergeKey}`);
  return {
    id: `ha:event:${suffix.slice(0, 10)}`,
    label: candidate.label,
    eventType: candidate.eventType,
    startTime: candidate.time,
    endTime: candidate.time,
    temporalPrecision: candidate.temporalPrecision,
    involvedEntities: [candidate.entityId],
    sourceStatus: candidate.sourceStatus,
    ...(candidate.reviewStatus ? { reviewStatus: candidate.reviewStatus } : {}),
    confidence: candidate.sourceConfidence,
    factType: 'asserted',
    provenance: uniqueProvenance(candidate.provenance),
    ...(candidate.qid ? { sourceIds: { wikidata: [candidate.qid] } } : {}),
  };
}

function uniqueProvenance(provenance: Provenance[]): Provenance[] {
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

/** FNV-1a hash; deterministic across runs. */
export function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// E6/E7/E8 — temporal window matching + association score
// ---------------------------------------------------------------------------

export interface TemporalChangeWindow {
  id: string;
  polityId: string;
  fromTime: number;
  toTime: number;
  confidence: number;
  changeType: string;
}

export interface AssociationInput {
  event: HistoricalEvent;
  change: TemporalChangeWindow;
}

/** E6 — event window (start..end, precision-expanded) vs change window overlap. */
export function temporalOverlapScore(
  event: HistoricalEvent,
  change: TemporalChangeWindow,
): { score: number; overlaps: boolean; precisionPenalty: number } {
  const eventStart = toYear(event.startTime);
  const eventEnd = toYear(event.endTime ?? event.startTime);
  if (eventStart === null || eventEnd === null)
    return {
      score: 0,
      overlaps: false,
      precisionPenalty: PRECISION_PENALTY.UNKNOWN,
    };
  const changeStart = Math.min(change.fromTime, change.toTime);
  const changeEnd = Math.max(change.fromTime, change.toTime);
  const padding = precisionPadding(event.temporalPrecision);
  const paddedStart = eventStart - padding;
  const paddedEnd = eventEnd + padding;
  const overlaps = paddedStart <= changeEnd && paddedEnd >= changeStart;
  if (!overlaps)
    return {
      score: 0,
      overlaps: false,
      precisionPenalty: PRECISION_PENALTY[event.temporalPrecision],
    };
  // 1.0 when fully inside; falls off with distance from the change window.
  const gapFromStart = Math.max(0, changeStart - paddedStart);
  const gapFromEnd = Math.max(0, paddedEnd - changeEnd);
  const centerDistance = Math.max(gapFromStart, gapFromEnd);
  const windowSpan = Math.max(1, changeEnd - changeStart + 2 * padding);
  const score = Math.max(0, 1 - centerDistance / windowSpan);
  return {
    score: Math.min(1, score),
    overlaps: true,
    precisionPenalty: PRECISION_PENALTY[event.temporalPrecision],
  };
}

const PRECISION_PENALTY: Record<TemporalPrecision, number> = {
  DAY: 1.0,
  MONTH: 0.98,
  YEAR: 0.95,
  DECADE: 0.85,
  CENTURY: 0.75,
  UNKNOWN: 0.5,
};

function toYear(value: string | number | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
    return parseEraYear(value);
  }
  return null;
}

function precisionPadding(precision: TemporalPrecision): number {
  switch (precision) {
    case 'DAY':
    case 'MONTH':
      return 0;
    case 'YEAR':
      return 5;
    case 'DECADE':
      return 15;
    case 'CENTURY':
      return 50;
    default:
      return 100;
  }
}

/** E8 — simple explainable association score (no ML). */
export function associationScore(
  event: HistoricalEvent,
  change: TemporalChangeWindow,
  temporal: { score: number; overlaps: boolean; precisionPenalty: number },
  entityOverlap: boolean,
  placeOverlap: boolean | undefined,
): { score: number; entityScore: number; placeScore: number | undefined } {
  const entityScore = entityOverlap ? 1 : 0;
  const placeScore =
    placeOverlap === undefined ? undefined : placeOverlap ? 1 : 0;
  const sourceConfidence = Math.min(event.confidence, change.confidence);
  // associationScore = temporalScore × entityScore × placeScore(optional) ×
  // sourceConfidence × precisionPenalty. Any zero factor → 0 (no association).
  let score =
    temporal.score *
    entityScore *
    (placeScore ?? 1) *
    sourceConfidence *
    temporal.precisionPenalty;
  if (!temporal.overlaps) score = 0;
  return { score, entityScore, placeScore };
}

/** E9 — causality firewall: rejects any forbidden relation type. */
export function isForbiddenRelation(relation: string): boolean {
  return FORBIDDEN_RELATION_TYPES.has(relation);
}

/** E13 — association confidence ≤ min(event, change) confidence. */
export function associationConfidence(
  event: HistoricalEvent,
  change: TemporalChangeWindow,
  associationScoreValue: number,
): number {
  return Math.min(event.confidence, change.confidence, associationScoreValue);
}
