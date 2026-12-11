/**
 * WO-UI1 — build-time UI indexes (Gate UI18).
 *
 * Pre-indexes the K2–K5 artifacts by entity_id into data/ui-index/*.json so
 * the UI never scans the full datasets at runtime. Pure read of artifacts;
 * nothing recomputed (no geometry, no inference, no pattern mining).
 *
 * Usage: npx tsx scripts/build-ui-index.ts
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHANGE_TYPE_LABEL, EVENT_TYPE_LABEL, RELATION_TYPE_LABEL } from '../src/knowledge/adapters/knowledgeUi';
import type { EntityRegistry } from '../src/knowledge/types';

const OUT = 'data/ui-index';

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

interface ChangeArtifact { data: { facts: Array<Record<string, unknown>> } }
interface EventArtifact { data: { events: Array<Record<string, unknown>> } }
interface RelArtifact { data: { relationships: Array<Record<string, unknown>> } }
interface PatternArtifact { data: { patterns: Array<Record<string, unknown>> } }
interface AssocArtifact { data: { associations: Array<Record<string, unknown>> } }

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const generatedAt = new Date().toISOString();

  const registry = readJson<EntityRegistry>('data/entities.json');
  const events = readJson<EventArtifact>('data/knowledge/events/events.json').data.events;
  const changes = readJson<ChangeArtifact>('data/knowledge/temporal-change/temporal-change-facts.json').data.facts;
  const relationships = readJson<RelArtifact>('data/knowledge/relationships/relationships.json').data.relationships;
  const patterns = readJson<PatternArtifact>('data/knowledge/patterns/patterns.json').data.patterns;
  const associations = readJson<AssocArtifact>('data/knowledge/events/event-change-associations.json').data.associations;

  // --- Entity → changes / events / relations / patterns indexes (others only).
  const changesByEntity: Record<string, unknown[]> = {};
  for (const change of changes) {
    const polityId = String(change.polityId);
    (changesByEntity[polityId] ??= []).push({
      id: change.id,
      fromTime: change.fromTime,
      toTime: change.toTime,
      changeType: change.changeType,
      changeTypeLabel: CHANGE_TYPE_LABEL[String(change.changeType)] ?? String(change.changeType),
      areaBeforeKm2: change.areaBeforeKm2 ?? null,
      areaAfterKm2: change.areaAfterKm2 ?? null,
      addedAreaKm2: change.addedAreaKm2 ?? null,
      lostAreaKm2: change.lostAreaKm2 ?? null,
      netAreaChangeKm2: change.netAreaChangeKm2 ?? null,
      netAreaChangePct: change.netAreaChangePct ?? null,
      confidence: change.confidence,
      warnings: (change.warnings as string[] | undefined) ?? [],
      sourceStatus: change.sourceStatus,
      nonContiguous: ((change.warnings as string[] | undefined) ?? []).some((w) => w.includes('non-contiguous')),
    });
  }

  const eventsByEntity: Record<string, unknown[]> = {};
  const eventAssociations = new Map<string, Array<{ temporalChangeId: string; relationType: string }>>();
  for (const association of associations) {
    const key = String(association.eventId);
    const list = eventAssociations.get(key) ?? [];
    list.push({ temporalChangeId: String(association.temporalChangeId), relationType: String(association.relationType) });
    eventAssociations.set(key, list);
  }
  for (const event of events) {
    const entityId = String(event.involvedEntities?.[0]);
    (eventsByEntity[entityId] ??= []).push({
      id: event.id,
      eventType: event.eventType,
      eventTypeLabel: EVENT_TYPE_LABEL[String(event.eventType)] ?? String(event.eventType),
      label: event.label,
      year: event.startTime != null ? event.startTime : null,
      sourceStatus: event.sourceStatus,
      confidence: event.confidence,
      associations: eventAssociations.get(String(event.id)) ?? [],
    });
  }

  const relationsByEntity: Record<string, unknown[]> = {};
  for (const relation of relationships) {
    // Only non-zero, non-blocking relations; skip empty taxonomy types.
    const type = String(relation.relationType);
    if (!RELATION_TYPE_LABEL[type]) continue;
    const fromId = String(relation.fromId);
    const toId = String(relation.toId);
    const item = {
      id: relation.id,
      relationType: type,
      relationTypeLabel: RELATION_TYPE_LABEL[type],
      fromId,
      toId,
      confidence: relation.confidence,
      factType: relation.factType,
      navigateTo: fromId.startsWith('ha:') && toId.startsWith('ha:') ? toId : null,
    };
    (relationsByEntity[fromId] ??= []).push({ ...item, direction: 'outgoing' });
    if (toId.startsWith('ha:')) {
      (relationsByEntity[toId] ??= []).push({ ...item, direction: 'incoming' });
    }
  }

  const patternsByEntity: Record<string, unknown[]> = {};
  for (const pattern of patterns) {
    const entities = (pattern.entityIds as string[]) ?? [];
    const summary = patternSummary(pattern);
    const item = {
      id: pattern.id,
      patternType: pattern.patternType,
      startTime: pattern.startTime ?? null,
      endTime: pattern.endTime ?? null,
      sequence: pattern.sequence ?? undefined,
      sequenceLength: pattern.sequenceLength ?? undefined,
      occurrenceCount: pattern.occurrenceCount ?? undefined,
      runLength: pattern.runLength ?? undefined,
      confidence: pattern.confidence,
      derivedFrom: pattern.derivedFrom ?? [],
      summary,
    };
    for (const entityId of entities) {
      (patternsByEntity[entityId] ??= []).push(item);
    }
  }

  // --- Entity timeline (mixed record types, sorted by display year).
  const entityTimeline: Record<string, unknown[]> = {};
  const entityIds = new Set([...Object.keys(changesByEntity), ...Object.keys(eventsByEntity)]);
  for (const entityId of entityIds) {
    const items: Array<{ kind: string; year: number; yearEnd?: number; label: string; id: string }> = [];
    for (const change of changesByEntity[entityId] ?? []) {
      items.push({
        kind: 'change',
        year: Number(change.fromTime),
        yearEnd: Number(change.toTime),
        label: `${String(change.changeTypeLabel)} ${formatRange(change.fromTime, change.toTime)}`,
        id: String(change.id),
      });
    }
    for (const event of eventsByEntity[entityId] ?? []) {
      items.push({
        kind: 'event',
        year: Number(event.year ?? 0),
        label: `${String(event.eventTypeLabel)} (${String(event.label)})`,
        id: String(event.id),
      });
    }
    entityTimeline[entityId] = items.toSorted((a, b) => a.year - b.year || a.kind.localeCompare(b.kind));
  }

  const artifact = (name: string, data: unknown): void => {
    writeFileSync(join(OUT, name), JSON.stringify({ version: 1, generatedAt, data }, null, 2));
  };
  artifact('entity-overview.json', {
    entries: Object.fromEntries(
      registry.entities.map((entity) => [entity.entityId, {
        name: entity.name,
        observedFrom: entity.firstYear,
        observedTo: entity.lastYear,
        sourceStatus: entity.matchStatus,
      }]),
    ),
  });
  artifact('entity-changes.json', { byEntity: changesByEntity });
  artifact('entity-events.json', { byEntity: eventsByEntity });
  artifact('entity-relations.json', { byEntity: relationsByEntity });
  artifact('entity-patterns.json', { byEntity: patternsByEntity });
  artifact('entity-timeline.json', { byEntity: entityTimeline });

  writeFileSync(
    join(OUT, 'index-metadata.json'),
    JSON.stringify(
      {
        generatedAt,
        sourceHashes: {
          events: sha256File('data/knowledge/events/events.json'),
          changes: sha256File('data/knowledge/temporal-change/temporal-change-facts.json'),
          relationships: sha256File('data/knowledge/relationships/relationships.json'),
          patterns: sha256File('data/knowledge/patterns/patterns.json'),
          associations: sha256File('data/knowledge/events/event-change-associations.json'),
        },
        counts: {
          entitiesWithChanges: Object.keys(changesByEntity).length,
          entitiesWithEvents: Object.keys(eventsByEntity).length,
          entitiesWithRelations: Object.keys(relationsByEntity).length,
          entitiesWithPatterns: Object.keys(patternsByEntity).length,
        },
      },
      null,
      2,
    ),
  );
  console.log(`UI indexes written: ${Object.keys(changesByEntity).length} entities with changes, ${Object.keys(eventsByEntity).length} with events`);
}

function patternSummary(pattern: Record<string, unknown>): string {
  const type = String(pattern.patternType ?? '');
  switch (type) {
    case 'REPEATED_EXPANSION':
      return `${pattern.runLength ?? '?'} consecutive observed expansion intervals`;
    case 'REPEATED_CONTRACTION':
      return `${pattern.runLength ?? '?'} consecutive observed contraction intervals`;
    case 'LONG_STABILITY':
      return `${pattern.runLength ?? '?'} consecutive observed stable intervals`;
    case 'RECURRENCE':
      return `Repeated ${String(pattern.sequence?.[0] ?? '')} (${pattern.occurrenceCount ?? 0} occurrences)`;
    case 'RELATION_CHAIN':
      return `Predecessor/successor chain (${String(pattern.sequenceLength ?? 0)} steps)`;
    case 'CHANGE_SEQUENCE':
      return `Observed territorial-change sequence`;
    case 'MIXED_TRANSITION':
      return 'Cross-layer evidence bundle (change + event co-occurrence)';
    default:
      return `Observed ${String(pattern.patternType ?? 'pattern')}`;
  }
}

function formatRange(from: unknown, to: unknown): string {
  return `${String(from ?? '?')}–${String(to ?? '?')}`;
}

main();