/**
 * WO-N2 §10 — dataset-boundary classification patch.
 *
 * APPEARANCE / OBSERVATION_END changes are DATASET_BOUNDARY records: their
 * cause rows become causal_status NOT_APPLICABLE_DATASET_BOUNDARY (no genuine
 * transition to explain; no fabricated foundation/dissolution). Research
 * status is preserved for provenance; associated drivers stay UNKNOWN.
 *
 * Usage: npx tsx scripts/apply-n2-boundary-classification.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  DbTable,
  DriverRecord,
} from '../src/changeCause/types';

const DIR = 'data/change-cause';

function load<T>(name: string): DbTable<T> {
  return JSON.parse(readFileSync(join(DIR, name), 'utf8')) as DbTable<T>;
}

function save<T>(name: string, table: DbTable<T>): void {
  writeFileSync(join(DIR, name), JSON.stringify(table, null, 2));
}

function main(): void {
  const changes = load<ChangeRecord>('changes.json');
  const typeByChange = new Map(changes.table.map((c) => [c.change_id, c.change_type]));
  const causes = load<ChangeCauseRecord>('change-causes.json');
  let patched = 0;
  for (const cause of causes.table) {
    const type = typeByChange.get(cause.change_id);
    if (type !== 'APPEARANCE' && type !== 'OBSERVATION_END') continue;
    if (cause.causal_status === 'NOT_APPLICABLE_DATASET_BOUNDARY') continue;
    cause.causal_status = 'NOT_APPLICABLE_DATASET_BOUNDARY';
    patched += 1;
  }
  save('change-causes.json', causes);

  // Drivers anchored to boundary causes remain checked-UNKNOWN.
  const drivers = load<DriverRecord>('drivers.json');
  const boundaryCauseIds = new Set(causes.table.filter((c) => c.causal_status === 'NOT_APPLICABLE_DATASET_BOUNDARY').map((c) => c.change_cause_id));
  let driversReset = 0;
  for (const driver of drivers.table) {
    if (!boundaryCauseIds.has(driver.change_cause_id)) continue;
    if (driver.driver_status !== 'UNKNOWN') {
      driver.driver_status = 'UNKNOWN';
      driver.driver_type = 'UNKNOWN';
      driver.driver_summary = null;
      driver.confidence = 0;
      driversReset += 1;
    }
  }
  save('drivers.json', drivers);

  console.log(
    `N2 boundary classification: ${patched} cause rows set NOT_APPLICABLE_DATASET_BOUNDARY, ${driversReset} drivers reset to UNKNOWN`,
  );
}

main();
