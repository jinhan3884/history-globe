/**
 * WO-UI1 — Knowledge UI adapter + selectors (Gates UI2).
 *
 * Turns the raw K-layer JSON artifacts into stable UI view models. The UI
 * components never interpret K2–K5 raw schemas directly; they consume these
 * adapter outputs.
 *
 * Runtime behavior: the heavy artifacts (events, changes, relationships,
 * patterns) are pre-indexed once by `data/ui-index/*.json` (built by
 * scripts/build-ui-index.ts). This module only queries the indexes — no
 * per-click scans of the full datasets.
 *
 * Semantic safety is preserved: display labels never claim causality or
 * prediction; boundary facts stay distinct from historical events.
 */

import type { EntityKnowledge, EntityRegistry, HistoryEntity } from '../types';
import { nameKey } from '../slug';

/** Single source of truth for taxonomy display (no fabricated categories). */
export const EVENT_TYPE_LABEL: Record<string, string> = {
  FOUNDATION: 'Foundation',
  DISSOLUTION: 'Dissolution',
  SUCCESSION: 'Succession',
  CAPITAL_CHANGE: 'Capital change',
};

export const RELATION_TYPE_LABEL: Record<string, string> = {
  PREDECESSOR_OF: 'Predecessor',
  SUCCESSOR_OF: 'Successor',
  CAPITAL_AT: 'Capital',
  INVOLVES_ENTITY: 'Related events',
  OVERLAPS_TEMPORAL_CHANGE: 'Overlapping changes',
};

export const CHANGE_TYPE_LABEL: Record<string, string> = {
  EXPANSION: 'Expansion',
  CONTRACTION: 'Contraction',
  MIXED_CHANGE: 'Mixed change',
  STABLE: 'Stable',
  APPEARANCE: 'Appearance',
  OBSERVATION_END: 'End of observation',
};

// ---------------------------------------------------------------------------
// UI view models
// ---------------------------------------------------------------------------

export interface EntityOverviewVM {
  entityId: string;
  name: string;
  description: string | null;
  /** Dataset observation span — never presented as foundation/dissolution. */
  observedFrom: number;
  observedTo: number;
  capitals: string[];
  wikidataAvailable: boolean;
  wikipediaAvailable: boolean;
  sourceStatus: 'VALIDATED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNKNOWN';
  /** Only when a K3 source-backed event exists. */
  foundationYear?: number;
  dissolutionYear?: number;
}

export interface TimelineItemVM {
  id: string;
  kind: 'spatial' | 'change' | 'event';
  /** Display year (can be a range for changes). */
  year: number;
  yearEnd?: number;
  label: string;
  typeLabel?: string;
}

export interface ChangeItemVM {
  id: string;
  fromTime: number;
  toTime: number;
  changeType: string;
  changeTypeLabel: string;
  areaBeforeKm2: number | null;
  areaAfterKm2: number | null;
  addedAreaKm2: number | null;
  lostAreaKm2: number | null;
  netAreaChangeKm2: number | null;
  netAreaChangePct: number | null;
  confidence: number;
  warnings: string[];
  sourceStatus: string;
  nonContiguous: boolean;
}

export interface EventItemVM {
  id: string;
  eventType: string;
  eventTypeLabel: string;
  label: string;
  year: number | null;
  sourceStatus: string;
  confidence: number;
  associations: Array<{
    temporalChangeId: string;
    relationType: string;
  }>;
}

export interface RelationshipItemVM {
  id: string;
  relationType: string;
  relationTypeLabel: string;
  fromId: string;
  toId: string;
  direction: 'outgoing' | 'incoming';
  confidence: number;
  factType: string;
  /** clickable when the other endpoint is a HA internal entity id. */
  navigateTo: string | null;
}

export interface PatternItemVM {
  id: string;
  patternType: string;
  startTime?: number | null;
  endTime?: number | null;
  sequence?: string[];
  sequenceLength?: number;
  occurrenceCount?: number;
  runLength?: number;
  confidence: number;
  derivedFrom: string[];
  /** human-safe description — never interpretive labels. */
  summary: string;
}

// ---------------------------------------------------------------------------
// Indexed K datasets (loaded from data/ui-index/*.json)
// ---------------------------------------------------------------------------

export interface UiIndex {
  changesByEntity: Record<string, ChangeItemVM[]>;
  eventsByEntity: Record<string, EventItemVM[]>;
  relationsByEntity: Record<string, RelationshipItemVM[]>;
  patternsByEntity: Record<string, PatternItemVM[]>;
  /** entity id → arrival/succession facts for the timeline (spatial observations come from KG). */
  entityTimeline: Record<string, TimelineItemVM[]>;
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export function getEntityOverview(
  registry: EntityRegistry,
  knowledge: KnowledgeRegistryLike,
  entityId: string,
): EntityOverviewVM | null {
  const entity = registry.entities.find(
    (candidate) => candidate.entityId === entityId,
  );
  if (!entity) return null;
  const entry = knowledge.knowledge[entityId] ?? null;
  const overview: EntityOverviewVM = {
    entityId: entity.entityId,
    name: entity.name,
    description: entry?.description ?? null,
    observedFrom: entity.firstYear,
    observedTo: entity.lastYear,
    capitals: (entry?.capitals ?? [])
      .map((c) => c.label)
      .filter((label): label is string => label !== null),
    wikidataAvailable: Boolean(entry?.wikidataId),
    wikipediaAvailable: Boolean(entry?.wikipedia),
    sourceStatus: toSourceStatus(entity.matchStatus),
  };
  // Foundation/Dissolution only from K3 source-backed events — never from
  // dataset boundaries.
  const foundation = entry && parseEraYear(entry.inception);
  const dissolution = entry && parseEraYear(entry.dissolution);
  if (foundation !== null) overview.foundationYear = foundation;
  if (dissolution !== null) overview.dissolutionYear = dissolution;
  return overview;
}

export function getTerritoryChanges(
  index: UiIndex,
  entityId: string,
  time?: number,
): ChangeItemVM[] {
  const changes = index.changesByEntity[entityId] ?? [];
  if (time === undefined) return changes;
  return changes.filter(
    (change) => change.fromTime <= time && change.toTime >= time,
  );
}

export function getHistoricalEvents(
  index: UiIndex,
  entityId: string,
  timeRange?: { from: number; to: number },
): EventItemVM[] {
  const events = index.eventsByEntity[entityId] ?? [];
  if (!timeRange) return events;
  return events.filter(
    (event) =>
      event.year !== null &&
      event.year >= timeRange.from &&
      event.year <= timeRange.to,
  );
}

export function getRelationships(
  index: UiIndex,
  entityId: string,
  relationType?: string,
): RelationshipItemVM[] {
  const relations = index.relationsByEntity[entityId] ?? [];
  return relationType
    ? relations.filter((relation) => relation.relationType === relationType)
    : relations;
}

export function getPatterns(index: UiIndex, entityId: string): PatternItemVM[] {
  return index.patternsByEntity[entityId] ?? [];
}

export function getEntityTimeline(
  index: UiIndex,
  entityId: string,
): TimelineItemVM[] {
  return index.entityTimeline[entityId] ?? [];
}

// ---------------------------------------------------------------------------
// Helpers (pure; keep browser-safe)
// ---------------------------------------------------------------------------

export function toSourceStatus(
  matchStatus: string,
): EntityOverviewVM['sourceStatus'] {
  switch (matchStatus) {
    case 'confirmed':
      return 'VALIDATED';
    case 'probable':
      return 'PROBABLE';
    case 'ambiguous':
      return 'AMBIGUOUS';
    default:
      return 'UNKNOWN';
  }
}

export function parseEraYear(value: string | null): number | null {
  if (value === null) return null;
  const match = value.trim().match(/^(-?\d+)\s*(BC|CE|AD)?$/i);
  if (!match) return null;
  let n = parseInt(match[1]!, 10);
  if (!Number.isFinite(n)) return null;
  // '-27 CE' means 27 BCE; '27 BC' also means -27. '27 CE' stays +27.
  const era = match[2]?.toUpperCase();
  if (era === 'BC') n = -Math.abs(n);
  if (n === 0) n = -1; // no year 0 in the proleptic convention used by the dataset
  return n;
}

export function resolveFeatureToEntity(
  registry: EntityRegistry,
  name: string,
): HistoryEntity | null {
  return (
    registry.entities.find(
      (candidate) => nameKey(candidate.name) === nameKey(name),
    ) ?? null
  );
}

export function formatYear(year: number): string {
  if (year < 0) return `${Math.abs(year)} BC`;
  if (year === 0) return '1 BC';
  return `${year} CE`;
}

// Type-only alias matching KnowledgeRegistry without runtime import cycles.
export interface KnowledgeRegistryLike {
  knowledge: Record<string, EntityKnowledge>;
}
