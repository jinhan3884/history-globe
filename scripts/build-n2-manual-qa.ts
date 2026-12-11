/**
 * WO-N2 §18 — 20-record manual-review package generator.
 *
 * Stratified: boundaries (appearance/observation_end) + genuine transitions
 * (expansion/contraction/mixed/stable), ancient→modern, multiple regions,
 * PROBABLE + UNKNOWN_AFTER_RESEARCH outcomes.
 *
 * Usage: npx tsx scripts/build-n2-manual-qa.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  DbTable,
  DriverRecord,
  NarrativeRecord,
  SourceEvidenceRecord,
} from '../src/changeCause/types';

const DIR = 'data/change-cause';

function readTable<T>(name: string): T[] {
  return (JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>).table;
}

function main(): void {
  const generatedAt = new Date().toISOString();
  const sample = JSON.parse(
    readFileSync(join(DIR, 'poc-sample.json'), 'utf8'),
  ) as { sample: Array<{ change_id: string; era: string; region: string }> };
  const eraByChange = new Map(sample.sample.map((s) => [s.change_id, s.era]));
  const regionByChange = new Map(sample.sample.map((s) => [s.change_id, s.region]));
  const changes = readTable<ChangeRecord>('changes.json');
  const changeById = new Map(changes.map((c) => [c.change_id, c]));
  const sampleIds = new Set(sample.sample.map((s) => s.change_id));
  const narratives = readTable<NarrativeRecord>('narratives.json').filter((n) =>
    sampleIds.has(n.change_id),
  );
  const causes = readTable<ChangeCauseRecord>('change-causes.json');
  const drivers = readTable<DriverRecord>('drivers.json');
  const evidence = readTable<SourceEvidenceRecord>('source-evidence.json');
  const knowledge = JSON.parse(
    readFileSync('data/knowledge/entities-knowledge.json', 'utf8'),
  ) as { knowledge: Record<string, { label?: string; wikipedia?: { url?: string } | null }> };

  const narrativeByChange = new Map(narratives.map((n) => [n.change_id, n]));
  const causesByChange = new Map<string, ChangeCauseRecord[]>();
  for (const c of causes) {
    if (!sampleIds.has(c.change_id)) continue;
    const list = causesByChange.get(c.change_id) ?? [];
    list.push(c);
    causesByChange.set(c.change_id, list);
  }
  const driverByCause = new Map(drivers.map((d) => [d.change_cause_id, d]));
  const evidenceByRecord = new Map<string, SourceEvidenceRecord[]>();
  for (const row of evidence) {
    const list = evidenceByRecord.get(row.linked_record_id) ?? [];
    list.push(row);
    evidenceByRecord.set(row.linked_record_id, list);
  }

  // Stratified pick: all transitions with PROBABLE causes (2), a mix of
  // UNKNOWN transitions (10 across era/type), and boundaries (8 across
  // appearance/observation_end, entities with and without cached summaries).
  const probables = narratives.filter((n) => n.narrative_mode === 'CAUSE_SUPPORTED').map((n) => n.change_id);
  const transitionUnknowns = narratives
    .filter(
      (n) =>
        n.classification === 'HISTORICAL_TRANSITION' &&
        n.narrative_mode === 'CHANGE_ONLY' &&
        n.change_id !== probables[0] &&
        n.change_id !== probables[1],
    )
    .map((n) => n.change_id);
  const pickedTransitionUnknowns: string[] = [];
  const eraSeen = new Map<string, number>();
  for (const id of transitionUnknowns) {
    const era = eraByChange.get(id) ?? 'unknown';
    const count = eraSeen.get(era) ?? 0;
    if (count < 3) {
      pickedTransitionUnknowns.push(id);
      eraSeen.set(era, count + 1);
    }
    if (pickedTransitionUnknowns.length >= 10) break;
  }
  const boundaries = narratives
    .filter((n) => n.classification === 'DATASET_BOUNDARY')
    .sort((a, b) => a.change_id.localeCompare(b.change_id));
  const pickedBoundaries: string[] = [];
  const regionSeen = new Map<string, number>();
  // Fill remaining transition slots era-agnostic.
  for (const id of transitionUnknowns) {
    if (pickedTransitionUnknowns.length >= 10) break;
    if (!pickedTransitionUnknowns.includes(id)) pickedTransitionUnknowns.push(id);
  }
  for (const n of boundaries) {
    const region = regionByChange.get(n.change_id) ?? 'unknown';
    const count = regionSeen.get(region) ?? 0;
    if (count < 2) {
      pickedBoundaries.push(n.change_id);
      regionSeen.set(region, count + 1);
    }
  }
  // Fill remaining boundary slots region-agnostic.
  for (const n of boundaries) {
    if (pickedBoundaries.length >= 8) break;
    if (!pickedBoundaries.includes(n.change_id)) pickedBoundaries.push(n.change_id);
  }
  const picked = [
    ...probables,
    ...pickedTransitionUnknowns,
    ...pickedBoundaries,
  ].slice(0, 20);

  const sections: string[] = [
    '# WO-N2 — 20-record Manual Review Package (stratified, §18)',
    '',
    `Generated: ${generatedAt}`,
    '',
    'Stratification: 2 PROBABLE transitions + 10 UNKNOWN transitions (era-balanced) + 8 dataset boundaries (region-balanced). Every record: Title, Narrative, Classification, Observation, Change, Cause, Driver, Data Note, Sources, Evidence mapping.',
    '',
  ];
  let index = 0;
  for (const changeId of picked) {
    index += 1;
    const narrative = narrativeByChange.get(changeId);
    const change = changeById.get(changeId);
    if (!narrative || !change) continue;
    const rows = causesByChange.get(changeId) ?? [];
    const entityKnowledge = Object.entries(knowledge.knowledge).find(
      ([, k]) => k.entityId === change.entity_id,
    )?.[1];
    const sourceLines = (narrative.source_evidence_ids ?? [])
      .map((id) => evidenceByRecord.get(id))
      .filter((rows2): rows2 is SourceEvidenceRecord[] => !!rows2)
      .flat()
      .map(
        (row) =>
          `  - ${row.evidence_role} · ${row.source_type} · ${row.source_title}${row.source_url ? ` · ${row.source_url}` : ''}`,
      );
    sections.push(
      `## ${index}. ${narrative.headline}`,
      '',
      `- change_id: \`${changeId}\` · era: ${eraByChange.get(changeId) ?? '?'} · region: ${regionByChange.get(changeId) ?? '?'}`,
      `- Classification: **${narrative.classification}** · Mode: ${narrative.narrative_mode} · Words: ${narrative.word_count}`,
      '',
      `**Narrative.** ${narrative.summary_text}`,
      '',
      `**Observation.** ${change.from_observation_id ?? '(boundary)'} → ${change.to_observation_id ?? '(boundary)'}; area ${change.area_before_km2?.toFixed(0) ?? '?'} → ${change.area_after_km2?.toFixed(0) ?? '?'} km².`,
      `**Change.** ${change.change_type} (added ${change.area_added_km2.toFixed(0)} / lost ${change.area_lost_km2.toFixed(0)} / net ${change.net_area_change_km2.toFixed(0)} km²).`,
      `**Cause.** ${rows.length > 0 ? rows.map((c) => `${c.cause_type} · ${c.causal_status} · ${c.research_status}`).join(' | ') : 'NOT_APPLICABLE_DATASET_BOUNDARY (dataset boundary)'}`,
      `**Driver.** ${rows
        .map((c) => {
          const d = driverByCause.get(c.change_cause_id);
          return d ? `${d.driver_type} · ${d.driver_status}` : 'n/a';
        })
        .join(' | ') || 'UNKNOWN (checked)'}`,
      `**Data Note.** ${narrative.data_note}`,
      `**Sources.** ${sourceLines.length > 0 ? '\n' + sourceLines.join('\n') : 'Entity-level Wikipedia/Wikidata links in the panel (context only).'}`,
      `**Evidence mapping.** ${narrative.source_evidence_ids.length} evidence row(s) referenced: ${narrative.source_evidence_ids.join(', ') || '—'}`,
      '',
    );
  }

  mkdirSync('reports/wo-c1', { recursive: true });
  writeFileSync('reports/wo-c1/n2-manual-review-20.md', sections.join('\n'));
  console.log(`N2 manual-review package: ${picked.length} records written`);
}

main();
