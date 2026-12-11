/**
 * WO-UI1 — UI index loader (Gate UI18).
 *
 * Loads the pre-built entity indexes once per session (module-level
 * promise caches like knowledgeService) and exposes the adapter selectors
 * with a stable view-model boundary.
 */
import type { EntityRegistry } from '../types';
import {
  formatYear,
  getEntityOverview,
  getEntityTimeline,
  getHistoricalEvents,
  getPatterns,
  getRelationships,
  getTerritoryChanges,
  resolveFeatureToEntity,
  type ChangeItemVM,
  type EntityOverviewVM,
  type EventItemVM,
  type KnowledgeRegistryLike,
  type PatternItemVM,
  type RelationshipItemVM,
  type TimelineItemVM,
} from './knowledgeUi';

const INDEX_BASE = '/data/ui-index/';

const caches = {
  registry: null as Promise<EntityRegistry> | null,
  knowledge: null as Promise<KnowledgeRegistryLike> | null,
  changes: null as Promise<Record<string, ChangeItemVM[]>> | null,
  events: null as Promise<Record<string, EventItemVM[]>> | null,
  relations: null as Promise<Record<string, RelationshipItemVM[]>> | null,
  patterns: null as Promise<Record<string, PatternItemVM[]>> | null,
  timeline: null as Promise<Record<string, TimelineItemVM[]>> | null,
};

function loadRaw<T>(key: keyof typeof caches, url: string): Promise<T> {
  const existing = caches[key] as Promise<T> | null;
  if (existing) return existing;
  const promise = fetch(url, { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
      return res.json() as Promise<T>;
    })
    .catch((error: unknown) => {
      caches[key] = null; // don't poison on transient failure
      throw error;
    });
  caches[key] = promise as never;
  return promise;
}

/** ui-index files are wrapped as {data:{byEntity:…}}; unwrap the inner field. */
function loadIndexed<T>(key: keyof typeof caches, url: string): Promise<T> {
  return loadRaw<{ data: T }>(key, url).then((wrapped) => wrapped.data);
}

export function loadRegistry(): Promise<EntityRegistry> {
  return loadRaw('registry', '/data/entities.json');
}

export function loadKnowledge(): Promise<KnowledgeRegistryLike> {
  return loadRaw('knowledge', '/data/knowledge/entities-knowledge.json');
}

function loadChanges(): Promise<Record<string, ChangeItemVM[]>> {
  return loadIndexed<{ byEntity: Record<string, ChangeItemVM[]> }>(
    'changes',
    `${INDEX_BASE}entity-changes.json`,
  ).then((data) => data.byEntity);
}
function loadEvents(): Promise<Record<string, EventItemVM[]>> {
  return loadIndexed<{ byEntity: Record<string, EventItemVM[]> }>(
    'events',
    `${INDEX_BASE}entity-events.json`,
  ).then((data) => data.byEntity);
}
function loadRelations(): Promise<Record<string, RelationshipItemVM[]>> {
  return loadIndexed<{ byEntity: Record<string, RelationshipItemVM[]> }>(
    'relations',
    `${INDEX_BASE}entity-relations.json`,
  ).then((data) => data.byEntity);
}
function loadPatterns(): Promise<Record<string, PatternItemVM[]>> {
  return loadIndexed<{ byEntity: Record<string, PatternItemVM[]> }>(
    'patterns',
    `${INDEX_BASE}entity-patterns.json`,
  ).then((data) => data.byEntity);
}
function loadTimeline(): Promise<Record<string, TimelineItemVM[]>> {
  return loadIndexed<{ byEntity: Record<string, TimelineItemVM[]> }>(
    'timeline',
    `${INDEX_BASE}entity-timeline.json`,
  ).then((data) => data.byEntity);
}

/**
 * Polyfill-style index object consumed by the selectors. The selectors get
 * plain maps (entityId → items); empty entities simply have no entries.
 */
export async function loadEntityIndex(): Promise<{
  changesByEntity: Record<string, ChangeItemVM[]>;
  eventsByEntity: Record<string, EventItemVM[]>;
  relationsByEntity: Record<string, RelationshipItemVM[]>;
  patternsByEntity: Record<string, PatternItemVM[]>;
  entityTimeline: Record<string, TimelineItemVM[]>;
}> {
  const [changes, events, relations, patterns, timeline] = await Promise.all([
    loadChanges(),
    loadEvents(),
    loadRelations(),
    loadPatterns(),
    loadTimeline(),
  ]);
  return {
    changesByEntity: changes,
    eventsByEntity: events,
    relationsByEntity: relations,
    patternsByEntity: patterns,
    entityTimeline: timeline,
  };
}

export type {
  ChangeItemVM,
  EntityOverviewVM,
  EventItemVM,
  PatternItemVM,
  RelationshipItemVM,
  TimelineItemVM,
};

export {
  formatYear,
  getEntityOverview,
  getEntityTimeline,
  getHistoricalEvents,
  getPatterns,
  getRelationships,
  getTerritoryChanges,
  resolveFeatureToEntity,
};
export type { EntityRegistry, KnowledgeRegistryLike };
