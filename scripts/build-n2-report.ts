/**
 * WO-N2 — quantitative report builder (§19).
 *
 * Usage: npx tsx scripts/build-n2-report.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { lintNarrativeVoiceAll } from '../src/changeCause/voiceLint';
import { FORBIDDEN_PLACEHOLDERS } from '../tests/helpers/forbiddenPlaceholders';
import type {
  ChangeCauseRecord,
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
  ) as { sample: Array<{ change_id: string }> };
  const sampleIds = new Set(sample.sample.map((s) => s.change_id));
  const classification = readTable<{
    change_id: string;
    classification: string;
    data_note_present: boolean;
  }>('n2-classification.json').filter((row) => sampleIds.has(row.change_id));
  const narratives = readTable<NarrativeRecord>('narratives.json').filter((n) =>
    sampleIds.has(n.change_id),
  );
  const causes = readTable<ChangeCauseRecord>('change-causes.json');
  const drivers = readTable<DriverRecord>('drivers.json');
  const evidence = readTable<SourceEvidenceRecord>('source-evidence.json');

  const classByChange = new Map(classification.map((row) => [row.change_id, row]));
  const causesByChange = new Map<string, ChangeCauseRecord[]>();
  for (const c of causes) {
    const list = causesByChange.get(c.change_id) ?? [];
    list.push(c);
    causesByChange.set(c.change_id, list);
  }

  const transitions = classification.filter(
    (row) => row.classification === 'HISTORICAL_TRANSITION',
  );
  const boundaries = classification.filter(
    (row) => row.classification === 'DATASET_BOUNDARY',
  );

  const countCauseStatus = (status: string, ids?: Set<string>): number =>
    causes
      .filter(
        (c) =>
          c.causal_status === status &&
          (!ids || sampleIds.has(c.change_id)) &&
          (ids ? classByChange.get(c.change_id)?.classification === 'HISTORICAL_TRANSITION' : true),
      )
      .reduce((acc, c) => acc + (causesByChange.get(c.change_id)?.includes(c) ? 1 : 0), 0);

  const transitionCauses = causes.filter(
    (c) => classByChange.get(c.change_id)?.classification === 'HISTORICAL_TRANSITION',
  );
  const driverCount = (status: string): number =>
    drivers.filter(
      (d) =>
        d.driver_status === status &&
        classByChange.get(
          causes.find((c) => c.change_cause_id === d.change_cause_id)?.change_id ?? '',
        )?.classification === 'HISTORICAL_TRANSITION',
    ).length;

  const violations = lintNarrativeVoiceAll(narratives);
  const placeholderHits = narratives.filter((n) =>
    FORBIDDEN_PLACEHOLDERS.some((p) => n.summary_text.includes(p)),
  ).length;
  const dataNotes = narratives.filter((n) => n.data_note.length > 0).length;

  const sourceCount = (type: string): number =>
    evidence.filter(
      (e) =>
        e.source_type === type &&
        (sampleIds.has(e.linked_record_id) ||
          [...causesByChange.entries()]
            .filter(([changeId]) => sampleIds.has(changeId))
            .some(([, rows]) => rows.some((c) => c.change_cause_id === e.linked_record_id))),
    ).length;

  const report = {
    version: 1,
    generatedAt,
    historicalTransitions: transitions.length,
    datasetBoundaries: boundaries.length,
    observationVerified: classification.length,
    changeVerified: transitions.length,
    cause: {
      CONFIRMED: transitionCauses.filter((c) => c.causal_status === 'CONFIRMED').length,
      PROBABLE: transitionCauses.filter((c) => c.causal_status === 'PROBABLE').length,
      DISPUTED: transitionCauses.filter((c) => c.causal_status === 'DISPUTED').length,
      UNKNOWN_AFTER_RESEARCH: transitionCauses.filter(
        (c) => c.cause_type === 'UNKNOWN_AFTER_RESEARCH',
      ).length,
      NOT_RESEARCHED: transitionCauses.filter((c) => c.research_status === 'NOT_RESEARCHED')
        .length,
    },
    driver: {
      SUPPORTED: driverCount('SUPPORTED'),
      PROBABLE: driverCount('PROBABLE'),
      DISPUTED: driverCount('DISPUTED'),
      UNKNOWN: driverCount('UNKNOWN'),
    },
    narrativeComplete: narratives.length,
    placeholder: placeholderHits,
    metaNarratorHits: violations.length,
    dataNotes,
    sources: {
      wikipedia: sourceCount('WIKIPEDIA'),
      wikidata: sourceCount('WIKIDATA'),
      other: sourceCount('OTHER'),
    },
  };
  writeFileSync(join(DIR, 'n2-report.json'), JSON.stringify(report, null, 2));

  const md: string[] = [
    '# WO-N2 — Narrative Authoring Standard Report (200-change PoC)',
    '',
    `Generated: ${generatedAt}`,
    '',
    '```text',
    `HISTORICAL_TRANSITION          ${report.historicalTransitions}`,
    `DATASET_BOUNDARY               ${report.datasetBoundaries}`,
    `Observation verified           ${report.observationVerified}/200`,
    `Change verified/applicable     ${report.changeVerified}/200`,
    'Cause (transitions):',
    `  CONFIRMED                    ${report.cause.CONFIRMED}`,
    `  PROBABLE                     ${report.cause.PROBABLE}`,
    `  DISPUTED                     ${report.cause.DISPUTED}`,
    `  UNKNOWN_AFTER_RESEARCH       ${report.cause.UNKNOWN_AFTER_RESEARCH}`,
    `  NOT_RESEARCHED               ${report.cause.NOT_RESEARCHED}`,
    'Driver (transitions):',
    `  SUPPORTED                    ${report.driver.SUPPORTED}`,
    `  PROBABLE                     ${report.driver.PROBABLE}`,
    `  DISPUTED                     ${report.driver.DISPUTED}`,
    `  UNKNOWN                      ${report.driver.UNKNOWN}`,
    `Narrative complete             ${report.narrativeComplete}/200`,
    `Placeholder                    ${report.placeholder}`,
    `Forbidden meta-narrator hits   ${report.metaNarratorHits}`,
    `Data Notes present             ${report.dataNotes}/200`,
    'Sources:',
    `  Wikipedia rows               ${report.sources.wikipedia}`,
    `  Wikidata rows                ${report.sources.wikidata}`,
    `  Other rows                   ${report.sources.other}`,
    '```',
    '',
    '## Voice audit note',
    '',
    'Lint scope: all published narrative prose + headlines (repo artifact, runtime chunks, browser bundle). Data Notes are exempt by design (WO-N2 §3) — dataset/method commentary belongs there.',
    '',
    'Boundary narratives without a cached historical source use the measured extent + region as the historical state; entity-level Wikipedia summaries supply the political-status line where available (SUPPORTS_OBSERVATION evidence).',
  ];
  mkdirSync('reports/wo-c1', { recursive: true });
  writeFileSync('reports/wo-c1/n2-report.md', md.join('\n'));
  console.log(
    `N2: transitions ${report.historicalTransitions}, boundaries ${report.datasetBoundaries}, cause NOT_RESEARCHED ${report.cause.NOT_RESEARCHED}, meta-hits ${report.metaNarratorHits}, data-notes ${report.dataNotes}/200`,
  );
}

main();
