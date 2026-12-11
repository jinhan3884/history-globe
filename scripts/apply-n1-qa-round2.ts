/**
 * WO-N1 §17 — manual QA round 2: directional/semantic review of the
 * remaining PROBABLE causes. Demotes causes where the source-backed event
 * does not produce the observed change direction for the entity (e.g. a
 * treaty the entity LOST attached to an EXPANSION), and fixes mechanism
 * direction for cession outcomes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseRecord,
  DbTable,
  DriverRecord,
  SourceEvidenceRecord,
} from '../src/changeCause/types';

const DIR = 'data/change-cause';

function load<T>(name: string): DbTable<T> {
  return JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>;
}

function save<T>(name: string, table: DbTable<T>): void {
  writeFileSync(join(DIR, name), JSON.stringify(table, null, 2));
}

const DEMOTE: string[] = [
  // Caspian Summit does not explain Iran's dataset end (no event-driven end).
  'cause:tchange:observation_end:ha:spatial:iran:2010:2',
  // Saar Treaty (1956) precedes and does not explain the 1960 dataset boundary.
  'cause:tchange:observation_end:ha:spatial:west_germany:1960:2',
  // Hungarian conquest expands into the basin; it does not explain the
  // observed CONTRACTION direction without deeper review.
  'cause:tchange:pair:ha:spatial:magyars:800',
  // Treaty of Passarowitz (1718) was an Ottoman territorial LOSS; the change
  // is EXPANSION — direction mismatch. Also outside the compared interval.
  'cause:tchange:pair:ha:spatial:ottoman_empire:1700',
  // Skirmish at Bender: no territorial outcome for the observed expansion.
  'cause:tchange:pair:ha:spatial:ottoman_empire:1700:2',
  // Russia–Ukraine relations: Crimea annexation (2014) is outside the
  // 1920→1994 observation interval; the relation item is not a cause.
  'cause:tchange:pair:ha:spatial:ukraine:1920:2',
  // Budapest Memorandum: security assurances, not a territorial cause.
  'cause:tchange:pair:ha:spatial:ukraine:1920:3',
];

// Mechanism direction fixes: the entity CEDED territory in these events.
const MECHANISM_FIX: Record<string, string> = {
  'cause:tchange:pair:ha:spatial:paraguay:1815:2': 'TERRITORIAL_CESSION',
  'cause:tchange:pair:ha:spatial:polish_lithuanian_commonwealth:1650:2':
    'TERRITORIAL_CESSION',
};

function main(): void {
  const causes = load<ChangeCauseRecord>('change-causes.json');
  const drivers = load<DriverRecord>('drivers.json');
  const evidence = load<SourceEvidenceRecord>('source-evidence.json');

  const demoted = new Set<string>();
  for (const cause of causes.table) {
    if (DEMOTE.includes(cause.change_cause_id)) {
      cause.causal_status = 'UNKNOWN';
      cause.cause_type = 'UNKNOWN_AFTER_RESEARCH';
      cause.research_status = 'REQUIRES_MANUAL_REVIEW';
      cause.confidence = 0;
      cause.notes_short =
        (cause.notes_short ? `${cause.notes_short} ` : '') +
        '[manual QA round 2: event direction/outcome does not match the observed change; demoted]';
      demoted.add(cause.change_cause_id);
    }
    const mechanismFix = MECHANISM_FIX[cause.change_cause_id];
    if (mechanismFix) cause.mechanism = mechanismFix;
  }

  let demotedDrivers = 0;
  const causeById = new Map(causes.table.map((c) => [c.change_cause_id, c]));
  for (const driver of drivers.table) {
    const cause = causeById.get(driver.change_cause_id);
    const causeDemoted = cause && demoted.has(cause.change_cause_id);
    if (
      causeDemoted &&
      (driver.driver_status === 'SUPPORTED' || driver.driver_status === 'PROBABLE')
    ) {
      driver.driver_status = 'UNKNOWN';
      driver.driver_type = 'UNKNOWN';
      driver.driver_summary = null;
      driver.confidence = 0;
      demotedDrivers += 1;
    }
  }

  let rerolled = 0;
  for (const row of evidence.table) {
    const causeDemoted =
      (row.linked_record_type === 'cause' && demoted.has(row.linked_record_id)) ||
      (row.linked_record_type === 'driver' &&
        demoted.has(`cause:${row.linked_record_id.replace(/^driver:/, '')}`));
    if (!causeDemoted) continue;
    if (row.evidence_role === 'SUPPORTS_CAUSE' || row.evidence_role === 'SUPPORTS_DRIVER') {
      row.evidence_role = 'BACKGROUND_ONLY';
      row.verification_status = 'UNVERIFIED';
      rerolled += 1;
    }
  }

  save('change-causes.json', causes);
  save('drivers.json', drivers);
  save('source-evidence.json', evidence);

  const remaining = causes.table.filter((c) => c.causal_status === 'PROBABLE');
  console.log(
    `QA round 2: demoted ${demoted.size} causes, ${demotedDrivers} drivers, re-rolled ${rerolled} evidence rows; remaining PROBABLE: ${remaining.length}`,
  );
  console.log(
    'surviving:',
    remaining.map((c) => c.change_cause_id).join(', '),
  );
}

main();
