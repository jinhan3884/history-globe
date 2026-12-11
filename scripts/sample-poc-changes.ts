/**
 * WO-C1 — 200-change PoC sample selection.
 *
 * Sampling method (recorded in the output artifact and reports):
 *  - Universe: every `changes` row with change_type != STABLE (measured
 *    transitions only; STABLE has no territorial change to explain).
 *  - Researchability constraint: the entity must carry a Wikidata QID
 *    (the PoC research step is a Wikidata → Wikipedia lookup; entities
 *    without a QID cannot be researched by this pipeline yet).
 *  - Stratification: change_type × era (ancient <500, medieval 500–1499,
 *    early modern 1500–1799, modern ≥1800; reference year = from_time ?? to_time).
 *  - Allocation: proportional to cell size with a minimum of 2 per
 *    non-empty cell, normalized to exactly 200.
 *  - Selection within a cell: deterministic seeded PRNG (mulberry32,
 *    seed 20260906) over candidates sorted by change_id — reproducible.
 *  - Region labels (approximate, from observation centroids) are recorded
 *    for reporting but do not drive allocation.
 *
 * Usage: npx tsx scripts/sample-poc-changes.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ChangeRecord, ObservationRecord } from '../src/changeCause/types';
import { regionOf } from '../src/changeCause/region';

const OUT = 'data/change-cause';
const TARGET = 200;
const SEED = 20260906;

interface RegistryEntity {
  entityId: string;
  wikidataId: string | null;
}
interface DbTableFile<T> {
  table: T[];
}
interface SampleRow {
  change_id: string;
  entity_id: string;
  change_type: string;
  era: string;
  region: string;
  ref_year: number | null;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** Deterministic 32-bit PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function eraOf(year: number): string {
  if (year < 500) return 'ancient';
  if (year < 1500) return 'medieval';
  if (year < 1800) return 'early_modern';
  return 'modern';
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const generatedAt = new Date().toISOString();
  const changes = readJson<DbTableFile<ChangeRecord>>(join(OUT, 'changes.json')).table;
  const observations = readJson<DbTableFile<ObservationRecord>>(
    join(OUT, 'observations.json'),
  ).table;
  const registry = readJson<{ entities: RegistryEntity[] }>('data/entities.json');

  const qidByEntity = new Map(
    registry.entities
      .filter((e) => e.wikidataId)
      .map((e) => [e.entityId, e.wikidataId as string]),
  );
  const obsById = new Map(observations.map((o) => [o.observation_id, o]));

  const candidates = changes.filter((change) => {
    if (change.change_type === 'STABLE') return false;
    return qidByEntity.has(change.entity_id);
  });

  // Region label from the midpoint observation centroids (from + to).
  const regionOfChange = (change: ChangeRecord): string => {
    const points: Array<{ lon: number | null; lat: number | null }> = [];
    if (change.from_observation_id) {
      const obs = obsById.get(change.from_observation_id);
      if (obs) points.push({ lon: obs.centroid_lon, lat: obs.centroid_lat });
    }
    if (change.to_observation_id) {
      const obs = obsById.get(change.to_observation_id);
      if (obs) points.push({ lon: obs.centroid_lon, lat: obs.centroid_lat });
    }
    const lons = points.map((p) => p.lon).filter((v): v is number => v !== null);
    const lats = points.map((p) => p.lat).filter((v): v is number => v !== null);
    if (lons.length === 0 || lats.length === 0) return 'unclassified';
    return regionOf(
      lons.reduce((a, b) => a + b, 0) / lons.length,
      lats.reduce((a, b) => a + b, 0) / lats.length,
    );
  };

  interface Cell {
    key: string;
    rows: Array<{ change: ChangeRecord; region: string; refYear: number | null }>;
  }
  const cells = new Map<string, Cell>();
  for (const change of candidates) {
    const ref = change.from_observation_id
      ? (obsById.get(change.from_observation_id)?.valid_from ?? null)
      : (obsById.get(change.to_observation_id ?? '')?.valid_from ?? null);
    const era = ref !== null ? eraOf(ref) : 'unclassified';
    const key = `${change.change_type}|${era}`;
    const cell = cells.get(key) ?? { key, rows: [] };
    cell.rows.push({ change, region: regionOfChange(change), refYear: ref });
    cells.set(key, cell);
  }

  // Proportional allocation with a minimum of 2 per non-empty cell.
  const nonEmpty = [...cells.values()];
  const minTotal = nonEmpty.length * 2;
  if (minTotal > TARGET) throw new Error('too many cells for the target size');
  const alloc = new Map<string, number>();
  let allocated = 0;
  for (const cell of nonEmpty) {
    const share = Math.max(2, Math.floor((cell.rows.length / candidates.length) * TARGET));
    alloc.set(cell.key, share);
    allocated += share;
  }
  // Trim or top up to exactly TARGET, respecting per-cell availability.
  const rng = mulberry32(SEED);
  const keys = nonEmpty.map((c) => c.key);
  while (allocated > TARGET) {
    const pick = keys
      .filter((k) => (alloc.get(k) ?? 0) > 2)
      .sort((a, b) => (alloc.get(b) ?? 0) - (alloc.get(a) ?? 0))[0];
    if (!pick) break;
    alloc.set(pick, (alloc.get(pick) ?? 0) - 1);
    allocated -= 1;
  }
  while (allocated < TARGET) {
    const pick = keys
      .filter((k) => (alloc.get(k) ?? 0) < cells.get(k)!.rows.length)
      .sort((a, b) => cells.get(b)!.rows.length - cells.get(a)!.rows.length)[0];
    if (!pick) break;
    alloc.set(pick, (alloc.get(pick) ?? 0) + 1);
    allocated += 1;
  }
  const sample: SampleRow[] = [];
  for (const cell of nonEmpty) {
    const take = alloc.get(cell.key) ?? 0;
    const sorted = cell.rows.toSorted((a, b) =>
      a.change.change_id.localeCompare(b.change.change_id),
    );
    const pool = [...sorted];
    for (let i = 0; i < take && pool.length > 0; i += 1) {
      const idx = Math.floor(rng() * pool.length);
      const picked = pool.splice(idx, 1)[0]!;
      sample.push({
        change_id: picked.change.change_id,
        entity_id: picked.change.entity_id,
        change_type: picked.change.change_type,
        era: cell.key.split('|')[1] ?? 'unclassified',
        region: picked.region,
        ref_year: picked.refYear,
      });
    }
  }
  sample.sort((a, b) => a.change_id.localeCompare(b.change_id));

  const artifact = {
    version: 1,
    generatedAt,
    method: {
      universe: 'changes.change_type != STABLE',
      researchability: 'entity has a Wikidata QID in data/entities.json',
      stratification: 'change_type × era(ancient<500, medieval 500-1499, early_modern 1500-1799, modern>=1800)',
      allocation: 'proportional to cell size, min 2 per non-empty cell, trimmed/topped-up to exactly 200',
      selection: 'mulberry32 PRNG, seed 20260906, over candidates sorted by change_id',
      regionLabels: 'approximate centroid buckets, reporting only',
      universeSize: changes.filter((c) => c.change_type !== 'STABLE').length,
      candidateSize: candidates.length,
    },
    sample,
  };
  writeFileSync(join(OUT, 'poc-sample.json'), JSON.stringify(artifact, null, 2));

  const byType: Record<string, number> = {};
  const byEra: Record<string, number> = {};
  const byRegion: Record<string, number> = {};
  for (const row of sample) {
    byType[row.change_type] = (byType[row.change_type] ?? 0) + 1;
    byEra[row.era] = (byEra[row.era] ?? 0) + 1;
    byRegion[row.region] = (byRegion[row.region] ?? 0) + 1;
  }
  console.log(`PoC sample: ${sample.length} changes`);
  console.log('by type:', JSON.stringify(byType));
  console.log('by era:', JSON.stringify(byEra));
  console.log('by region:', JSON.stringify(byRegion));
}

main();
