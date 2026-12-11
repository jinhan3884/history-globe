/**
 * WO-C1-HF1 — narrative record builder (placeholder elimination).
 *
 * Generates a narrative for EVERY displayable valid change in the
 * change-cause DB: cause-supported changes get richer source-grounded
 * narratives; all others get truthful CHANGE_ONLY narratives with explicit
 * uncertainty. No placeholders.
 *  - data/change-cause/narratives.json        (full table, repo artifact)
 *  - data/change-cause/narratives/<slug>.json (per-entity chunks, runtime)
 * N1: reads drivers.json + events-enriched.json and composes full
 * 120–220-word narratives for researched (PoC) changes.
 * Outputs:
 *  - data/change-cause/narratives.json        (full table, repo artifact)
 *  - data/change-cause/narratives/<slug>.json (per-entity chunks, runtime)
 *
 * Usage: npx tsx scripts/build-narratives.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildNarrative } from '../src/changeCause/narrative';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  DbTable,
  DriverRecord,
  EntityNarrativeChunk,
  EntityRecord,
  EventRecord,
  NarrativeRecord,
  ObservationRecord,
  SourceEvidenceRecord,
} from '../src/changeCause/types';

const DIR = 'data/change-cause';
const CHUNK_DIR = join(DIR, 'narratives');

function readTable<T>(name: string): T[] {
  return (JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>).table;
}

/** Reads an optional artifact; missing file (e.g. not yet built) → []. */
function readTableOptional<T>(name: string): T[] {
  try {
    return readTable<T>(name);
  } catch {
    return [];
  }
}
function entitySlug(entityId: string): string {
  return entityId.replace(/^ha:polity:/, '');
}

function main(): void {
  const generatedAt = new Date().toISOString();
  const changes = readTable<ChangeRecord>('changes.json');
  const entities = readTable<EntityRecord>('entities.json');
  const observations = readTable<ObservationRecord>('observations.json');
  const causes = readTable<ChangeCauseRecord>('change-causes.json');
  const drivers = readTableOptional<DriverRecord>('drivers.json');
  const events: EventRecord[] = [
    ...readTable<EventRecord>('events.json'),
    ...readTableOptional<EventRecord>('events-enriched.json'),
  ];
  const evidence = readTable<SourceEvidenceRecord>('source-evidence.json');
  // Entity-level historical context: the cached C1 Wikipedia summary supplies
  // the historical-status line for dataset-boundary narratives.
  const knowledgeRaw = JSON.parse(
    readFileSync('data/knowledge/entities-knowledge.json', 'utf8'),
  ) as {
    knowledge: Record<
      string,
      { entityId: string; wikipedia?: { title?: string; url?: string; summary?: string } | null }
    >;
  };
  const knowledgeByEntity = new Map<
    string,
    { historicalStatus: string | null; sourceTitle: string | null; sourceUrl: string | null }
  >();
  for (const [id, k] of Object.entries(knowledgeRaw.knowledge)) {
    knowledgeByEntity.set(id, {
      historicalStatus: k.wikipedia?.summary ? firstSentence(k.wikipedia.summary) : null,
      sourceTitle: k.wikipedia?.title ?? null,
      sourceUrl: k.wikipedia?.url ?? null,
    });
  }

  /** First sentence of a summary, trimmed — used as historical-status line. */
  function firstSentence(summary: string): string {
    const trimmed = summary.trim();
    const match = /^(.{20,}?[.!?])\s/.exec(trimmed);
    return (match ? match[1] : trimmed.slice(0, 220)).replace(/\s+/g, ' ');
  }
  const entityById = new Map(entities.map((e) => [e.entity_id, e]));
  const obsById = new Map(observations.map((o) => [o.observation_id, o]));

/** Primary-cause ranking: PROBABLE/CONFIRMED above DISPUTED above UNKNOWN. */
function rank(cause: ChangeCauseRecord): number {
  if (cause.causal_status === 'CONFIRMED') return 3;
  if (cause.causal_status === 'PROBABLE') return 2;
  if (cause.causal_status === 'DISPUTED') return 1;
  return 0;
}

  const causesByChange = new Map<string, ChangeCauseRecord[]>();
  for (const c of causes) {
    const list = causesByChange.get(c.change_id) ?? [];
    list.push(c);
    causesByChange.set(c.change_id, list);
  }
  // Primary cause first: PROBABLE before UNKNOWN-family, then by confidence.
  for (const list of causesByChange.values()) {
    list.sort((a, b) => rank(b) - rank(a) || b.confidence - a.confidence);
  }
  const eventById = new Map(events.map((e) => [e.event_id, e]));
  const driverByCause = new Map(drivers.map((d) => [d.change_cause_id, d]));
  const evidenceByCause = new Map<string, SourceEvidenceRecord[]>();
  for (const row of evidence) {
    if (row.linked_record_type !== 'cause') continue;
    const list = evidenceByCause.get(row.linked_record_id) ?? [];
    list.push(row);
    evidenceByCause.set(row.linked_record_id, list);
  }

  const narratives: NarrativeRecord[] = [];
  const skipped: string[] = [];
  const wordCounts: number[] = [];
  const modeCounts: Record<string, number> = {};
  const observationEvidenceRows: SourceEvidenceRecord[] = [];
  const seenObservationEvidence = new Set(evidence.map((row) => row.evidence_id));
  for (const change of changes) {
    const entity = entityById.get(change.entity_id);
    if (!entity) {
      skipped.push(change.change_id);
      continue;
    }
    const causeList = causesByChange.get(change.change_id) ?? [];
    const cause = causeList[0] ?? null;
    const causeEvidence = cause
      ? (evidenceByCause.get(cause.change_cause_id) ?? [])
      : [];
    const fromObservation = change.from_observation_id
      ? (obsById.get(change.from_observation_id) ?? null)
      : null;
    const toObservation = change.to_observation_id
      ? (obsById.get(change.to_observation_id) ?? null)
      : null;
    // WO-N2: SUPPORTS_OBSERVATION evidence for boundary narratives comes from
    // the entity's cached Wikipedia source (historical-state line).
    const isBoundaryChange =
      change.change_type === 'APPEARANCE' || change.change_type === 'OBSERVATION_END';
    const context = knowledgeByEntity.get(change.entity_id) ?? null;
    const observationEvidence: SourceEvidenceRecord[] =
      isBoundaryChange && context?.sourceTitle
        ? [
            {
              evidence_id: `evidence:observation:${change.change_id}:1`,
              linked_record_type: 'observation',
              linked_record_id:
                change.from_observation_id ?? change.to_observation_id ?? change.change_id,
              source_type: 'WIKIPEDIA',
              source_title: context.sourceTitle ?? entity.name,
              source_url: context.sourceUrl,
              source_id: null,
              evidence_role: 'SUPPORTS_OBSERVATION',
              evidence_text:
                context.historicalStatus ??
                `Historical status of ${entity.name} around the observation date.`,
              retrieved_at: generatedAt,
              verification_status: 'PROBABLE',
              confidence: 0.7,
            },
          ]
        : [];
    const record = buildNarrative({
      change,
      entity,
      fromObservation,
      toObservation,
      cause,
      additionalCauses: causeList.slice(1),
      event: cause?.event_id ? (eventById.get(cause.event_id) ?? null) : null,
      driver: cause ? (driverByCause.get(cause.change_cause_id) ?? null) : null,
      evidence: causeEvidence,
      observationEvidence,
      entityContext: {
        historicalStatus: context?.historicalStatus ?? null,
      },
    });
    if (!record) {
      skipped.push(change.change_id);
      continue;
    }
    narratives.push(record);
    for (const row of observationEvidence) {
      if (!seenObservationEvidence.has(row.evidence_id)) {
        observationEvidenceRows.push(row);
        seenObservationEvidence.add(row.evidence_id);
      }
    }
    wordCounts.push(record.word_count);
    modeCounts[record.narrative_mode] = (modeCounts[record.narrative_mode] ?? 0) + 1;
  }
  // Persist SUPPORTS_OBSERVATION rows alongside the existing evidence table.
  if (observationEvidenceRows.length > 0) {
    const evidenceTable: DbTable<SourceEvidenceRecord> = {
      version: 1,
      generatedAt,
      table: [...evidence, ...observationEvidenceRows],
    };
    writeFileSync(
      join(DIR, 'source-evidence.json'),
      JSON.stringify(evidenceTable, null, 2),
    );
  }

  // WO-N2 §10 classification artifact.
  const classificationRows = narratives.map((n) => ({
    change_id: n.change_id,
    classification: n.classification,
    data_note_present: n.data_note.length > 0,
  }));
  writeFileSync(
    join(DIR, 'n2-classification.json'),
    JSON.stringify({ version: 1, generatedAt, table: classificationRows }, null, 2),
  );

  const artifact: DbTable<NarrativeRecord> = {
    version: 1,
    generatedAt,
    table: narratives,
  };
  writeFileSync(join(DIR, 'narratives.json'), JSON.stringify(artifact, null, 2));

  // --- per-entity chunks for the runtime panel (lazy per-entity fetch) ------
  mkdirSync(CHUNK_DIR, { recursive: true });
  const byEntity = new Map<string, NarrativeRecord[]>();
  for (const record of narratives) {
    const change = changes.find((c) => c.change_id === record.change_id);
    if (!change) continue;
    const list = byEntity.get(change.entity_id) ?? [];
    list.push(record);
    byEntity.set(change.entity_id, list);
  }
  let chunkCount = 0;
  for (const [entityId, records] of byEntity) {
    records.sort((a, b) => a.change_id.localeCompare(b.change_id));
    const chunk: EntityNarrativeChunk = {
      version: 1,
      generatedAt,
      entityId,
      narratives: records,
    };
    writeFileSync(
      join(CHUNK_DIR, `${entitySlug(entityId)}.json`),
      JSON.stringify(chunk),
    );
    chunkCount += 1;
  }

  const withinTarget = wordCounts.filter((n) => n >= 70 && n <= 150).length;
  const avg =
    wordCounts.length > 0
      ? (wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length).toFixed(1)
      : '0';
  console.log(
    `narratives: ${narratives.length}/${changes.length} generated (coverage ${((narratives.length / changes.length) * 100).toFixed(1)}%), ${chunkCount} entity chunks, avg ${avg} words, ${withinTarget}/${narratives.length} within 70–150`,
  );
  console.log('modes:', JSON.stringify(modeCounts));
  if (skipped.length > 0) console.log('skipped ids:', skipped.join(', '));
}

main();
