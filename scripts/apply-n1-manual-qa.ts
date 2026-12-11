/**
 * WO-N1 §17 — manual QA patcher (deterministic, reproducible).
 *
 * Cross-checks every PROBABLE cause's Wikipedia evidence for entity
 * attribution. Records whose extract does not name the entity (or a listed
 * synonym) are DEMOTED to UNKNOWN_AFTER_RESEARCH / REQUIRES_MANUAL_REVIEW —
 * never silently kept. Associated drivers are demoted to UNKNOWN and their
 * assertion evidence is re-rolled to BACKGROUND_ONLY (provenance kept).
 *
 * Usage: npx tsx scripts/apply-n1-manual-qa.ts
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

function readTable<T>(name: string): T[] {
  return (JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>).table;
}

function writeTable<T>(name: string, rows: T[]): void {
  const raw = JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>;
  writeFileSync(
    join(DIR, name),
    JSON.stringify({ ...raw, table: rows }, null, 2),
  );
}

/**
 * Unambiguous entity-label synonyms observed in sources. Only exact,
 * well-known equivalences belong here (e.g. Magyar polity ↔ Hungarian).
 */
const ENTITY_SYNONYMS: Record<string, string[]> = {
  magyars: ['hungarian'],
  'achaemenid empire': ['persia', 'persian'],
};

function main(): void {
  const causes = readTable<ChangeCauseRecord>('change-causes.json');
  const drivers = readTable<DriverRecord>('drivers.json');
  const evidence = readTable<SourceEvidenceRecord>('source-evidence.json');
  const changes = readTable<{ change_id: string; entity_id: string; change_type: string }>(
    'changes.json',
  );
  const entities = readTable<{ entity_id: string; name: string }>(
    'entities.json',
  );
  const entityById = new Map(entities.map((e) => [e.entity_id, e.name]));
  const entityByChange = new Map(
    changes.map((c) => [c.change_id, entityById.get(c.entity_id) ?? '']),
  );

  const wikiCauseEvidence = new Map<string, SourceEvidenceRecord[]>();
  for (const row of evidence) {
    if (row.evidence_role === 'SUPPORTS_CAUSE' && row.source_type === 'WIKIPEDIA') {
      const list = wikiCauseEvidence.get(row.linked_record_id) ?? [];
      list.push(row);
      wikiCauseEvidence.set(row.linked_record_id, list);
    }
  }

  const demotedCauses = new Set<string>();
  for (const cause of causes) {
    if (cause.causal_status !== 'PROBABLE' && cause.causal_status !== 'CONFIRMED')
      continue;
    const entityName = (entityByChange.get(cause.change_id) ?? '').toLowerCase();
    const tokens = [entityName, ...(ENTITY_SYNONYMS[entityName] ?? [])].filter(
      (t) => t.length >= 4,
    );
    const extracts = wikiCauseEvidence.get(cause.change_cause_id) ?? [];
    const attributed = extracts.some((row) => {
      const text = row.evidence_text.toLowerCase();
      return tokens.some((token) => text.includes(token));
    });
    if (attributed) continue;
    demotedCauses.add(cause.change_cause_id);
  }

  // WO-N1 semantic rule: an APPEARANCE change is a dataset boundary. A war
  // or other asserted cause cannot "cause" a dataset boundary (appearance ≠
  // foundation) — demote any asserted cause on APPEARANCE changes to
  // manual review regardless of extract attribution.
  const typeByChange = new Map(changes.map((c) => [c.change_id, c.change_type]));
  for (const cause of causes) {
    if (typeByChange.get(cause.change_id) !== 'APPEARANCE') continue;
    if (cause.cause_type === 'UNKNOWN_AFTER_RESEARCH') continue;
    if (cause.research_status === 'REQUIRES_MANUAL_REVIEW') continue;
    demotedCauses.add(cause.change_cause_id);
  }

  let demotedCount = 0;
  for (const cause of causes) {
    if (!demotedCauses.has(cause.change_cause_id)) continue;
    cause.causal_status = 'UNKNOWN';
    cause.cause_type = 'UNKNOWN_AFTER_RESEARCH';
    cause.research_status = 'REQUIRES_MANUAL_REVIEW';
    cause.confidence = 0;
    cause.notes_short =
      (cause.notes_short ? `${cause.notes_short} ` : '') +
      '[manual QA: source extract lacks entity attribution; demoted]';
    demotedCount += 1;
  }

  // Demote drivers anchored to demoted causes (or any asserted driver whose
  // evidence does not exist).
  let demotedDrivers = 0;
  const driverById = new Map(drivers.map((d) => [d.driver_id, d]));
  for (const cause of causes) {
    const driver = driverById.get(
      `driver:${cause.change_cause_id.replace(/^cause:/, '')}`,
    );
    if (!driver) continue;
    const wasAsserted =
      driver.driver_status === 'SUPPORTED' || driver.driver_status === 'PROBABLE';
    const causeDemoted = demotedCauses.has(cause.change_cause_id);
    if (!causeDemoted && wasAsserted) continue;
    if (wasAsserted) {
      driver.driver_status = 'UNKNOWN';
      driver.driver_type = 'UNKNOWN';
      driver.driver_summary = null;
      driver.confidence = 0;
      demotedDrivers += 1;
    }
  }

  // Re-roll assertion evidence of demoted records to BACKGROUND_ONLY.
  let rerolledEvidence = 0;
  for (const row of evidence) {
    if (row.linked_record_type === 'cause' && demotedCauses.has(row.linked_record_id)) {
      if (row.evidence_role === 'SUPPORTS_CAUSE') {
        row.evidence_role = 'BACKGROUND_ONLY';
        row.verification_status = 'UNVERIFIED';
        rerolledEvidence += 1;
      }
    }
    if (row.linked_record_type === 'driver') {
      const causeId = `cause:${row.linked_record_id.replace(/^driver:/, '')}`;
      if (demotedCauses.has(causeId) && row.evidence_role === 'SUPPORTS_DRIVER') {
        row.evidence_role = 'BACKGROUND_ONLY';
        row.verification_status = 'UNVERIFIED';
        rerolledEvidence += 1;
      }
    }
  }

  writeTable('change-causes.json', causes);
  writeTable('drivers.json', drivers);
  writeTable('source-evidence.json', evidence);

  const remainingProbable = causes.filter((c) => c.causal_status === 'PROBABLE').length;
  console.log(
    `manual QA patch: demoted ${demotedCount} causes, ${demotedDrivers} drivers, re-rolled ${rerolledEvidence} evidence rows; remaining PROBABLE: ${remainingProbable}`,
  );
  if (demotedCauses.size > 0)
    console.log('demoted ids:', [...demotedCauses].join(', '));
}

main();
