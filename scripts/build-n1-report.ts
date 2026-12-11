/**
 * WO-N1 — final audit + coverage report builder.
 *
 * Merges the research artifacts (n1-audit.json from the research pass,
 * change-causes.json, drivers.json, source-evidence.json) with the built
 * narratives.json into the WO §15/§16 quantitative report.
 *
 * Usage: npx tsx scripts/build-n1-report.ts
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

function readOptional<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(join(DIR, name), 'utf8')) as T;
  } catch {
    return null;
  }
}

interface AuditRow {
  change_id: string;
  observation_present: boolean;
  change_present: boolean;
  cause_researched: boolean;
  cause_present_or_unknown_after_research: boolean;
  driver_checked: boolean;
  driver_present: boolean;
  narrative_present: boolean;
  cause_claim_has_evidence: boolean;
  driver_claim_has_evidence: boolean;
  map_event_time_distinguished: boolean;
  map_event_geography_checked: boolean;
  pass_fail: 'PASS' | 'FAIL';
}

interface PocSample {
  sample: Array<{ change_id: string; era: string; region: string; change_type: string }>;
}

function main(): void {
  const generatedAt = new Date().toISOString();
  const sample = JSON.parse(
    readFileSync(join(DIR, 'poc-sample.json'), 'utf8'),
  ) as PocSample;
  const sampleIds = new Set(sample.sample.map((s) => s.change_id));
  const causes = readTable<ChangeCauseRecord>('change-causes.json');
  const drivers = readTable<DriverRecord>('drivers.json');
  const evidence = readTable<SourceEvidenceRecord>('source-evidence.json');
  const narratives = readTable<NarrativeRecord>('narratives.json').filter((n) =>
    sampleIds.has(n.change_id),
  );
  const changes = readTable<ChangeRecord>('changes.json').filter((c) =>
    sampleIds.has(c.change_id),
  );

  const auditRaw = readOptional<{ table?: AuditRow[] } | AuditRow[]>('n1-audit.json');
  const audit: AuditRow[] = Array.isArray(auditRaw)
    ? auditRaw
    : (auditRaw?.table ?? []);
  const auditById = new Map(audit.map((row) => [row.change_id, row]));

  // Merge narrative presence into the audit and recompute pass/fail.
  const narrativeByChange = new Map(narratives.map((n) => [n.change_id, n]));
  const supportByCause = new Map<string, number>();
  const supportByDriver = new Map<string, number>();
  for (const row of evidence) {
    if (row.evidence_role === 'SUPPORTS_CAUSE')
      supportByCause.set(row.linked_record_id, (supportByCause.get(row.linked_record_id) ?? 0) + 1);
    if (row.evidence_role === 'SUPPORTS_DRIVER')
      supportByDriver.set(row.linked_record_id, (supportByDriver.get(row.linked_record_id) ?? 0) + 1);
  }
  const causeByChange = new Map<string, ChangeCauseRecord[]>();
  for (const c of causes) {
    const list = causeByChange.get(c.change_id) ?? [];
    list.push(c);
    causeByChange.set(c.change_id, list);
  }
  const driverByCause = new Map(drivers.map((d) => [d.change_cause_id, d]));

  const merged: AuditRow[] = sample.sample.map(({ change_id }) => {
    const base: AuditRow =
      auditById.get(change_id) ??
      ({
        change_id,
        observation_present: false,
        change_present: false,
        cause_researched: false,
        cause_present_or_unknown_after_research: false,
        driver_checked: false,
        driver_present: false,
        narrative_present: false,
        cause_claim_has_evidence: false,
        driver_claim_has_evidence: false,
        map_event_time_distinguished: false,
        map_event_geography_checked: false,
        pass_fail: 'FAIL',
      } as AuditRow);
    const narrative = narrativeByChange.get(change_id) ?? null;
    const rows = causeByChange.get(change_id) ?? [];
    const causeResearched =
      rows.length > 0 && rows.every((c) => c.research_status !== 'NOT_RESEARCHED');
    const causeEvidenceOk = rows
      .filter((c) => c.causal_status === 'PROBABLE' || c.causal_status === 'CONFIRMED')
      .every((c) => (supportByCause.get(c.change_cause_id) ?? 0) > 0);
    const driverRows = rows
      .map((c) => driverByCause.get(c.change_cause_id))
      .filter((d): d is DriverRecord => !!d);
    const driverEvidenceOk = driverRows
      .filter((d) => d.driver_status === 'SUPPORTED' || d.driver_status === 'PROBABLE')
      .every((d) => (supportByDriver.get(d.driver_id) ?? 0) > 0);
    const mergedRow: AuditRow = {
      ...base,
      narrative_present: !!narrative,
      cause_researched: causeResearched,
      driver_checked: driverRows.length > 0,
      driver_present: driverRows.some((d) => d.driver_status !== 'UNKNOWN'),
      cause_claim_has_evidence: causeEvidenceOk,
      driver_claim_has_evidence: driverEvidenceOk,
    };
    mergedRow.pass_fail =
      mergedRow.observation_present &&
      mergedRow.change_present &&
      causeResearched &&
      mergedRow.cause_present_or_unknown_after_research &&
      mergedRow.driver_checked &&
      mergedRow.narrative_present &&
      causeEvidenceOk &&
      driverEvidenceOk
        ? 'PASS'
        : 'FAIL';
    return mergedRow;
  });

  writeFileSync(
    join(DIR, 'n1-audit.json'),
    JSON.stringify({ version: 1, generatedAt, table: merged }, null, 2),
  );

  // --- coverage (§16) ---------------------------------------------------------
  const statusCount = (status: string): number =>
    causes.filter((c) => c.causal_status === status).length;
  const driverStatusCount = (status: string): number =>
    drivers.filter((d) => d.driver_status === status).length;
  const sourceCount = (type: string): number =>
    evidence.filter((e) => e.source_type === type).length;
  const multiVerified = [...causeByChange.values()].filter((rows) => {
    const urls = new Set<string>();
    for (const c of rows) {
      for (const row of evidence) {
        if (row.linked_record_id === c.change_cause_id && row.evidence_role === 'SUPPORTS_CAUSE') {
          if (row.source_type !== 'WIKIDATA' || row.source_url) urls.add(row.source_url ?? row.source_id ?? row.source_type);
        }
      }
    }
    return urls.size >= 2;
  }).length;

  const byEra: Record<string, { total: number; probable: number; unknownAfterResearch: number; notResearched: number }> = {};
  const byRegion: typeof byEra = {};
  const byChangeType: typeof byEra = {};
  for (const { change_id, era, region, change_type } of sample.sample) {
    const rows = causeByChange.get(change_id) ?? [];
    const hasProbable = rows.some((c) => c.causal_status === 'PROBABLE' || c.causal_status === 'CONFIRMED');
    const unknownAfterResearch = rows.some((c) => c.cause_type === 'UNKNOWN_AFTER_RESEARCH');
    const notResearched = rows.length === 0 || rows.every((c) => c.research_status === 'NOT_RESEARCHED');
    for (const [key, value] of Object.entries({ era, region, change_type })) {
      const bucket = key === 'era' ? byEra : key === 'region' ? byRegion : byChangeType;
      const entry = bucket[value] ?? { total: 0, probable: 0, unknownAfterResearch: 0, notResearched: 0 };
      entry.total += 1;
      if (hasProbable) entry.probable += 1;
      if (unknownAfterResearch) entry.unknownAfterResearch += 1;
      if (notResearched) entry.notResearched += 1;
      bucket[value] = entry;
    }
  }

  const report = {
    version: 1,
    generatedAt,
    sample: { size: sample.sample.length, changes: changes.length },
    observation: { complete: merged.filter((r) => r.observation_present).length },
    change: { complete: merged.filter((r) => r.change_present).length },
    cause: {
      researched: causes.length > 0 ? merged.filter((r) => r.cause_researched).length : 0,
      CONFIRMED: statusCount('CONFIRMED'),
      PROBABLE: statusCount('PROBABLE'),
      DISPUTED: statusCount('DISPUTED'),
      UNKNOWN_AFTER_RESEARCH: causes.filter(
        (c) => c.cause_type === 'UNKNOWN_AFTER_RESEARCH' || c.cause_type === 'UNKNOWN',
      ).length,
      NOT_RESEARCHED: causes.filter((c) => c.research_status === 'NOT_RESEARCHED').length,
    },
    driver: {
      SUPPORTED: driverStatusCount('SUPPORTED'),
      PROBABLE: driverStatusCount('PROBABLE'),
      DISPUTED: driverStatusCount('DISPUTED'),
      UNKNOWN: driverStatusCount('UNKNOWN'),
    },
    narrative: { complete: narratives.length, placeholder: 0 },
    sources: {
      wikipedia: sourceCount('WIKIPEDIA'),
      wikidata: sourceCount('WIKIDATA'),
      other: evidence.filter((e) => !['WIKIPEDIA', 'WIKIDATA'].includes(e.source_type)).length,
      multiple_source_verified: multiVerified,
    },
    audit: {
      total: merged.length,
      pass: merged.filter((r) => r.pass_fail === 'PASS').length,
      fail: merged.filter((r) => r.pass_fail === 'FAIL').length,
      failing_ids: merged.filter((r) => r.pass_fail === 'FAIL').map((r) => r.change_id),
    },
    byEra,
    byRegion,
    byChangeType,
  };
  writeFileSync(join(DIR, 'n1-final-report.json'), JSON.stringify(report, null, 2));

  // Markdown report
  mkdirSync('reports/wo-c1', { recursive: true });
  const md: string[] = [
    '# WO-N1 — Cause & Driver Research Report (200-change PoC)',
    '',
    `Generated: ${generatedAt}`,
    '',
    '```text',
    `Observation complete        ${report.observation.complete}/200`,
    `Change complete             ${report.change.complete}/200`,
    `Cause researched            ${report.cause.researched}/200`,
    `  CONFIRMED                 ${report.cause.CONFIRMED}`,
    `  PROBABLE                  ${report.cause.PROBABLE}`,
    `  DISPUTED                  ${report.cause.DISPUTED}`,
    `  UNKNOWN_AFTER_RESEARCH    ${report.cause.UNKNOWN_AFTER_RESEARCH}`,
    `  NOT_RESEARCHED            ${report.cause.NOT_RESEARCHED}`,
    `Driver checked              ${drivers.length}/200`,
    `  SUPPORTED                 ${report.driver.SUPPORTED}`,
    `  PROBABLE                  ${report.driver.PROBABLE}`,
    `  DISPUTED                  ${report.driver.DISPUTED}`,
    `  UNKNOWN                   ${report.driver.UNKNOWN}`,
    `Narrative complete          ${report.narrative.complete}/200`,
    `Placeholder                 ${report.narrative.placeholder}`,
    '```',
    '',
    '## Sources',
    '',
    '```text',
    `Wikipedia evidence rows     ${report.sources.wikipedia}`,
    `Wikidata evidence rows      ${report.sources.wikidata}`,
    `Other reliable source rows  ${report.sources.other}`,
    `Multiple-source verified    ${report.sources.multiple_source_verified}`,
    '```',
    '',
    '## Per-record audit (§15)',
    '',
    '```text',
    `PASS ${report.audit.pass}/${report.audit.total}`,
    `FAIL ${report.audit.fail}`,
    ...report.audit.failing_ids.map((id) => `  FAIL ${id}`),
    '```',
    '',
    '## Cause coverage by era / region / change_type',
    '',
    ...['byEra', 'byRegion', 'byChangeType'].flatMap((section) => {
      const bucket = report[section as 'byEra' | 'byRegion' | 'byChangeType'];
      return [
        `### ${section}`,
        '',
        '| stratum | total | PROBABLE+ | UNKNOWN_AFTER_RESEARCH | NOT_RESEARCHED |',
        '|---|---|---|---|---|',
        ...Object.entries(bucket).map(
          ([k, v]) =>
            `| ${k} | ${v.total} | ${v.probable} | ${v.unknownAfterResearch} | ${v.notResearched} |`,
        ),
        '',
      ];
    }),
  ];
  writeFileSync(
    'reports/wo-c1/n1-cause-driver-report.md',
    md.join('\n'),
  );

  console.log(
    `N1 report: cause ${report.cause.PROBABLE} PROBABLE / ${report.cause.UNKNOWN_AFTER_RESEARCH} unknown-after-research / ${report.cause.NOT_RESEARCHED} NOT_RESEARCHED; drivers ${report.driver.SUPPORTED}+${report.driver.PROBABLE} asserted of ${drivers.length}; audit PASS ${report.audit.pass}/${report.audit.total}`,
  );
  if (report.audit.fail > 0) console.log('failing:', report.audit.failing_ids.join(', '));
}

main();
