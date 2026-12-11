/**
 * WO-C1 — runtime UI bundle builder.
 *
 * Packs the PoC-enriched changes (narrative + cause + sources) into
 * data/change-cause/ui-bundle.json for the left panel. Changes outside the
 * PoC sample keep their existing ui-index Data rendering; the bundle only
 * adds Narrative/Cause/Sources for researched changes.
 *
 * Usage: npx tsx scripts/build-ui-bundle.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  DbTable,
  DriverRecord,
  EntityRecord,
  EventRecord,
  NarrativeRecord,
  ObservationRecord,
  SourceEvidenceRecord,
  UiBundle,
  UiChangeRecord,
} from '../src/changeCause/types';

const DIR = 'data/change-cause';
const CHANGE_TYPE_LABELS: Record<string, string> = {
  APPEARANCE: 'Appearance (dataset boundary)',
  EXPANSION: 'Expansion',
  CONTRACTION: 'Contraction',
  MIXED_CHANGE: 'Mixed change',
  FRAGMENTATION: 'Fragmentation',
  MERGER: 'Merger',
  DISSOLUTION: 'Dissolution',
  OBSERVATION_END: 'Observation end (dataset boundary)',
  STABLE: 'Stable',
  OTHER: 'Other',
};

function readTable<T>(name: string): T[] {
  return (JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>).table;
}

/** Optional artifact (may not exist yet) → [] when missing. */
function readTableOptional<T>(name: string): T[] {
  try {
    return readTable<T>(name);
  } catch {
    return [];
  }
}

function main(): void {
  const generatedAt = new Date().toISOString();
  const changes = readTable<ChangeRecord>('changes.json');
  const entities = readTable<EntityRecord>('entities.json');
  const observations = readTable<ObservationRecord>('observations.json');
  const events = readTable<EventRecord>('events.json');
  const causes = readTable<ChangeCauseRecord>('change-causes.json');
  const drivers = readTableOptional<DriverRecord>('drivers.json');
  const evidence = readTable<SourceEvidenceRecord>('source-evidence.json');
  const narratives = readTable<NarrativeRecord>('narratives.json');
  const sample = JSON.parse(readFileSync(join(DIR, 'poc-sample.json'), 'utf8')) as {
    sample: Array<{ change_id: string }>;
  };

  const entityById = new Map(entities.map((e) => [e.entity_id, e]));
  const obsById = new Map(observations.map((o) => [o.observation_id, o]));
  const eventById = new Map(events.map((e) => [e.event_id, e]));
  const causeByChange = new Map(causes.map((c) => [c.change_id, c]));
  const narrativeByChange = new Map(narratives.map((n) => [n.change_id, n]));
  const evidenceByChange = new Map<string, SourceEvidenceRecord[]>();
  for (const row of evidence) {
    if (row.linked_record_type !== 'cause') continue;
    const list = evidenceByChange.get(row.linked_record_id) ?? [];
    list.push(row);
    evidenceByChange.set(row.linked_record_id, list);
  }
  const driverByCause = new Map(drivers.map((d) => [d.change_cause_id, d]));
  // cause rows link to changes via change_cause.change_id
  const evidenceForChange = (changeId: string): SourceEvidenceRecord[] => {
    const cause = causeByChange.get(changeId);
    if (!cause) return [];
    return evidenceByChange.get(cause.change_cause_id) ?? [];
  };

  const changesById: Record<string, UiChangeRecord> = {};
  const entityChangeIds: Record<string, string[]> = {};
  for (const { change_id } of sample.sample) {
    const change = changes.find((c) => c.change_id === change_id);
    if (!change) continue;
    const entity = entityById.get(change.entity_id);
    if (!entity) continue;
    const cause = causeByChange.get(change.change_id) ?? null;
    const narrative = narrativeByChange.get(change.change_id) ?? null;
    const fromObs = change.from_observation_id
      ? obsById.get(change.from_observation_id)
      : undefined;
    const toObs = change.to_observation_id
      ? obsById.get(change.to_observation_id)
      : undefined;
    // Boundary facts carry zero areas; use the adjacent observation's real area.
    const areaBeforeKm2 =
      change.change_type === 'OBSERVATION_END' && fromObs?.area_km2 != null
        ? fromObs.area_km2
        : change.area_before_km2;
    const areaAfterKm2 =
      change.change_type === 'APPEARANCE' && toObs?.area_km2 != null
        ? toObs.area_km2
        : change.area_after_km2;
    const causeEvent = cause?.event_id ? eventById.get(cause.event_id) : undefined;
    const driver = cause ? (driverByCause.get(cause.change_cause_id) ?? null) : null;
    const record: UiChangeRecord = {
      changeId: change.change_id,
      entityId: change.entity_id,
      entityName: entity.name,
      fromTime: fromObs?.valid_from ?? null,
      toTime: toObs?.valid_from ?? null,
      changeType: change.change_type,
      changeTypeLabel: CHANGE_TYPE_LABELS[change.change_type] ?? change.change_type,
      areaBeforeKm2,
      areaAfterKm2,
      areaAddedKm2: change.area_added_km2,
      areaLostKm2: change.area_lost_km2,
      netAreaChangeKm2: change.net_area_change_km2,
      netAreaChangePct: change.relative_area_change,
      centroidShiftKm: change.centroid_shift_km,
      overlapRatio: change.overlap_ratio,
      changeStatus: change.change_status,
      confidence: change.confidence,
      warnings: [],
      narrative: narrative
        ? {
            narrativeId: narrative.narrative_id,
            narrativeMode: narrative.narrative_mode,
            classification: narrative.classification,
            headline: narrative.headline,
            summaryText: narrative.summary_text,
            dataNote: narrative.data_note,
            wordCount: narrative.word_count,
            verificationStatus: narrative.verification_status,
            causeStatus: narrative.cause_status,
            researchStatus: narrative.research_status,
          }
        : null,
      cause: cause
        ? {
            causeType: cause.cause_type,
            mechanism: cause.mechanism,
            causalStatus: cause.causal_status,
            confidence: cause.confidence,
            researchStatus: cause.research_status,
            eventId: cause.event_id,
            eventName: causeEvent?.event_name ?? null,
            notesShort: cause.notes_short,
          }
        : null,
      driver: driver
        ? {
            driverId: driver.driver_id,
            driverType: driver.driver_type,
            driverSummary: driver.driver_summary,
            driverStatus: driver.driver_status,
            confidence: driver.confidence,
          }
        : null,
      sources: evidenceForChange(change.change_id).map((row) => ({
        evidenceId: row.evidence_id,
        sourceType: row.source_type,
        sourceTitle: row.source_title,
        sourceUrl: row.source_url,
        sourceId: row.source_id,
        evidenceRole: row.evidence_role,
        verificationStatus: row.verification_status,
      })),
    };
    changesById[change.change_id] = record;
    const list = entityChangeIds[change.entity_id] ?? [];
    list.push(change.change_id);
    entityChangeIds[change.entity_id] = list;
  }
  // Order each entity's changes by fromTime.
  for (const ids of Object.values(entityChangeIds)) {
    ids.sort((a, b) => (changesById[a]?.fromTime ?? 0) - (changesById[b]?.fromTime ?? 0));
  }

  const bundle: UiBundle = {
    version: 1,
    generatedAt,
    changesById,
    entityChangeIds,
  };
  writeFileSync(join(DIR, 'ui-bundle.json'), JSON.stringify(bundle, null, 2));
  console.log(
    `ui-bundle: ${Object.keys(changesById).length} enriched changes across ${Object.keys(entityChangeIds).length} entities`,
  );
}

main();
