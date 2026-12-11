/**
 * WO-C1 — Cause-enrichment PoC over the 200-change sample.
 *
 * Research policy (causal safety):
 *  - Wikidata claim lookups alone can never establish CONFIRMED causation;
 *    the automated pass tops out at PROBABLE.
 *  - OBSERVATION_END is a dataset boundary: it is only translated into a
 *    DISSOLUTION cause when the entity carries a P576 (dissolved/abolished)
 *    claim whose year equals the ending observation's valid_from year.
 *  - APPEARANCE is a dataset boundary: state-succession claims (P1365/P1366)
 *    are recorded as evidence only and require manual review.
 *  - Territorial changes (EXPANSION / CONTRACTION / MIXED_CHANGE) receive no
 *    cause row: area deltas cannot establish war/treaty causation.
 *
 * Idempotent: raw Wikidata responses are cached per QID under
 * data/change-cause/cache/wikidata/<QID>.json and reused on re-run.
 *
 * Usage: npx tsx scripts/enrich-causes.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  EntityRecord,
  ObservationRecord,
  SourceEvidenceRecord,
} from '../src/changeCause/types';

const OUT_DIR = 'data/change-cause';
const CACHE_DIR = join(OUT_DIR, 'cache', 'wikidata');
const WD_URL =
  'https://www.wikidata.org/w/api.php?action=wbgetentities' +
  '&props=labels|claims&languages=en&format=json&formatversion=2';
const BATCH_SIZE = 50;
const REQUEST_GAP_MS = 1050;

// ---------------------------------------------------------------------------
// Minimal Wikidata response shapes (formatversion=2)
// ---------------------------------------------------------------------------

interface WdSnak {
  snaktype: string;
  property: string;
  datatype?: string;
  datavalue?: { value: unknown; type: string };
}
interface WdStatement {
  mainsnak: WdSnak;
  rank?: string;
  qualifiers?: Record<string, WdSnak[]>;
}
interface WdEntity {
  id?: string;
  labels?: Record<string, { language: string; value: string }>;
  claims?: Record<string, WdStatement[]>;
}
interface CacheEntry {
  qid: string;
  fetchedAt: string | null;
  entity: WdEntity | null;
}

/** Extracted entity facts used by the mapping rules. */
interface EntityFacts {
  qid: string;
  label: string | null;
  fetchedAt: string | null;
  isHuman: boolean;
  /** P576 (dissolved/abolished) truthy statements with parsed years. */
  dissolved: Array<{
    year: number;
    precision: number;
    statement: WdStatement;
  }>;
  p1366: string[]; // replaced by (successors)
  p1365: string[]; // replaces (predecessors)
  p571: string[]; // inception time strings
  p31: string[]; // instance-of QIDs
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}
const sleep = (ms: number): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
};


function isValidQid(qid: string): boolean {
  return /^Q\d+$/.test(qid);
}

/** Parse the year out of a Wikidata time string, e.g. "+1848-01-01T00:00:00Z" or "+-0500-...". */
function yearOfTime(time: string): number | null {
  const m = /^\+?(-?\d{1,16})/.exec(time);
  return m ? Number.parseInt(m[1], 10) : null;
}
function asTimeValue(value: unknown): { time: string; precision: number } | null {
  if (typeof value !== 'object' || value === null) return null;
  const rec = value as { time?: unknown; precision?: unknown };
  if (typeof rec.time !== 'string') return null;
  return {
    time: rec.time,
    precision: typeof rec.precision === 'number' ? rec.precision : 9,
  };
}

/** Compact verbatim-ish rendering of a snak's datavalue for evidence text. */
function snakValueText(snak: WdSnak): string {
  if (snak.snaktype !== 'value' || !snak.datavalue) return `snaktype=${snak.snaktype}`;
  const { value, type } = snak.datavalue;
  const tv = asTimeValue(value);
  if (tv) return `${tv.time} (precision ${tv.precision})`;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return `${String(value)} (${type})`;
  }
  return JSON.stringify(value);
}

function qualifiersText(statement: WdStatement): string {
  const quals = statement.qualifiers;
  if (!quals) return '';
  const parts: string[] = [];
  for (const [prop, snaks] of Object.entries(quals)) {
    parts.push(`${prop}=${snaks.map(snakValueText).join(', ')}`);
  }
  return parts.join('; ');
}

function truthyStatements(entity: WdEntity, prop: string): WdStatement[] {
  return (entity.claims?.[prop] ?? []).filter(
    (s) => s.mainsnak.snaktype === 'value' && (s.rank ?? 'normal') !== 'deprecated',
  );
}

function itemQids(statements: WdStatement[]): string[] {
  const out: string[] = [];
  for (const s of statements) {
    const v = s.mainsnak.datavalue?.value;
    // formatversion=2 keeps wikibase-entityid values as objects with an `id` field.
    if (typeof v === 'string' && isValidQid(v)) {
      out.push(v);
      continue;
    }
    if (typeof v === 'object' && v !== null) {
      const rec = v as { id?: unknown };
      if (typeof rec.id === 'string' && isValidQid(rec.id)) out.push(rec.id);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Network layer (batched, cached, ~1 req/s, one retry)
// ---------------------------------------------------------------------------

let lastRequestAt = 0;

async function fetchEntityBatch(qids: string[]): Promise<Map<string, WdEntity | null>> {
  const gap = Date.now() - lastRequestAt;
  if (gap < REQUEST_GAP_MS) await sleep(REQUEST_GAP_MS - gap);
  lastRequestAt = Date.now();

  const url = `${WD_URL}&ids=${qids.join('|')}`;
  let body: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = await res.json();
      break;
    } catch (err) {
      if (attempt === 1) {
        console.warn(`  WARN: wbgetentities failed for batch ${qids[0]}..: ${String(err)}`);
        return new Map();
      }
      await sleep(1000);
    }
  }
  if (!body || typeof body !== 'object') return new Map();
  const entities = (body as { entities?: Record<string, WdEntity> }).entities;
  const out = new Map<string, WdEntity | null>();
  for (const qid of qids) {
    const e = entities?.[qid];
    out.set(qid, e ?? null);
  }
  return out;
}

/** Load-or-fetch entity records for all QIDs; writes one cache file per QID. */
async function ensureEntities(qids: string[]): Promise<{
  records: Map<string, CacheEntry>;
  failed: string[];
  fetchedCount: number;
  cacheHits: number;
}> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const records = new Map<string, CacheEntry>();
  const missing: string[] = [];
  let cacheHits = 0;

  for (const qid of qids) {
    const cachePath = join(CACHE_DIR, `${qid}.json`);
    if (existsSync(cachePath)) {
      records.set(qid, readJson<CacheEntry>(cachePath));
      cacheHits++;
    } else {
      missing.push(qid);
    }
  }

  let fetchedCount = 0;
  const failed: string[] = [];
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    const got = await fetchEntityBatch(batch);
    if (got.size === 0) {
      failed.push(...batch);
    } else {
      const fetchedAt = new Date().toISOString();
      for (const qid of batch) {
        const entry: CacheEntry = { qid, fetchedAt, entity: got.get(qid) ?? null };
        records.set(qid, entry);
        writeFileSync(join(CACHE_DIR, `${qid}.json`), JSON.stringify(entry, null, 2));
      }
      fetchedCount += batch.length;
    }
  }
  return { records, failed, fetchedCount, cacheHits };
}

function extractFacts(entry: CacheEntry): EntityFacts {
  const qid = entry.qid;
  const entity = entry.entity;
  const base: EntityFacts = {
    qid,
    label: entity?.labels?.en?.value ?? null,
    fetchedAt: entry.fetchedAt,
    isHuman: false,
    dissolved: [],
    p1366: [],
    p1365: [],
    p571: [],
    p31: [],
  };
  if (!entity) return base;

  base.isHuman = itemQids(truthyStatements(entity, 'P31')).includes('Q5');

  for (const s of truthyStatements(entity, 'P576')) {
    const tv = asTimeValue(s.mainsnak.datavalue?.value);
    if (!tv) continue;
    const year = yearOfTime(tv.time);
    if (year === null) continue;
    base.dissolved.push({ year, precision: tv.precision, statement: s });
  }
  base.p1366 = itemQids(truthyStatements(entity, 'P1366'));
  base.p1365 = itemQids(truthyStatements(entity, 'P1365'));
  base.p31 = itemQids(truthyStatements(entity, 'P31'));
  for (const s of truthyStatements(entity, 'P571')) {
    const tv = asTimeValue(s.mainsnak.datavalue?.value);
    if (tv) base.p571.push(`${tv.time} (precision ${tv.precision})`);
  }
  return base;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

interface SampleRow {
  change_id: string;
  entity_id: string;
  change_type: string;
  era: string;
  region: string;
  ref_year: number | null;
}
interface TableFile<T> {
  version: number;
  generatedAt: string;
  table: T[];
}
interface RegistryFile {
  entities: Array<{ entityId: string; wikidataId: string | null }>;
}
interface Stratum {
  total: number;
  probable: number;
  unknown: number;
  noCauseRow: number;
}

async function main(): Promise<void> {
  console.log('WO-C1 cause-enrichment PoC');
  const sample = readJson<{ sample: SampleRow[] }>(join(OUT_DIR, 'poc-sample.json')).sample;
  const changes = readJson<TableFile<ChangeRecord>>(join(OUT_DIR, 'changes.json')).table;
  const observations = readJson<TableFile<ObservationRecord>>(
    join(OUT_DIR, 'observations.json'),
  ).table;
  const entities = readJson<TableFile<EntityRecord>>(join(OUT_DIR, 'entities.json')).table;
  const registry = readJson<RegistryFile>(join('data', 'entities.json')).entities;

  const changeById = new Map(changes.map((c) => [c.change_id, c]));
  const obsById = new Map(observations.map((o) => [o.observation_id, o]));
  const entityById = new Map(entities.map((e) => [e.entity_id, e]));
  const registryQids = new Set(
    registry.map((e) => e.wikidataId).filter((q): q is string => q !== null && isValidQid(q)),
  );

  // 1. Resolve QIDs (entities table first, registry fallback).
  const qidByEntityId = new Map<string, string>();
  let unresearchable = 0;
  for (const row of sample) {
    let qid = entityById.get(row.entity_id)?.wikidata_id ?? null;
    if (!qid || !isValidQid(qid)) {
      qid = registry.find((e) => e.entityId === row.entity_id)?.wikidataId ?? null;
    }
    if (qid && isValidQid(qid)) qidByEntityId.set(row.entity_id, qid);
    else unresearchable++;
  }
  console.log(`sample rows: ${sample.length}`);
  console.log(`unresearchable (no QID): ${unresearchable}`);

  // 2. Fetch claims (+ labels) with cache.
  const wantedQids = [...new Set(qidByEntityId.values())];
  const { records, failed: fetchFailed, fetchedCount, cacheHits } = await ensureEntities(wantedQids);
  console.log(`entity QIDs: ${wantedQids.length} (API-fetched: ${fetchedCount}, cache hits: ${cacheHits}, failed: ${fetchFailed.length})`);

  const factsByQid = new Map<string, EntityFacts>();
  const failedQids = new Set(fetchFailed);
  for (const qid of wantedQids) {
    if (failedQids.has(qid)) continue;
    const entry = records.get(qid) ?? { qid, fetchedAt: null, entity: null };
    const facts = extractFacts(entry);
    factsByQid.set(qid, facts);
  }

  // Labels for successor/predecessor QIDs referenced by the sampled entities.
  const refQids = new Set<string>();
  for (const f of factsByQid.values()) {
    for (const q of [...f.p1366, ...f.p1365]) if (!factsByQid.has(q)) refQids.add(q);
  }
  if (refQids.size > 0) {
    console.log(`referenced successor/predecessor QIDs to look up: ${refQids.size}`);
    const ref = await ensureEntities([...refQids]);
    for (const qid of refQids) {
      const entry = ref.records.get(qid);
      if (entry && entry.entity && !factsByQid.has(qid)) {
        const f = extractFacts(entry);
        factsByQid.set(qid, f);
      }
    }
    if (ref.failed.length > 0) {
      console.warn(`  WARN: label lookup failed for ${ref.failed.length} QIDs`);
    }
  }

  // Reverse index: successor claim -> predecessor entity (for APPEARANCE rule c).
  const reverseP1366 = new Map<string, Array<{ qid: string; label: string | null }>>();
  for (const f of factsByQid.values()) {
    for (const succ of f.p1366) {
      const list = reverseP1366.get(succ) ?? [];
      list.push({ qid: f.qid, label: f.label });
      reverseP1366.set(succ, list);
    }
  }

  const guardHumanCount = [...factsByQid.values()].filter(
    (f) => f.isHuman && wantedQids.includes(f.qid),
  ).length;

  // 3. Apply mapping rules per sampled change.
  const causes: ChangeCauseRecord[] = [];
  const evidence: SourceEvidenceRecord[] = [];
  const counts = { ruleA: 0, ruleB: 0, ruleC: 0, ruleD: 0, ruleE: 0, fetchFail: 0 };
  const strata: Record<string, Map<string, Stratum>> = {
    byEra: new Map(),
    byRegion: new Map(),
    byChangeType: new Map(),
  };
  const bump = (kind: keyof typeof strata, key: string): Stratum => {
    const m = strata[kind];
    let s = m.get(key);
    if (!s) {
      s = { total: 0, probable: 0, unknown: 0, noCauseRow: 0 };
      m.set(key, s);
    }
    return s;
  };

  for (const row of sample) {
    const s = {
      era: bump('byEra', row.era),
      region: bump('byRegion', row.region),
      type: bump('byChangeType', row.change_type),
    };
    s.era.total++;
    s.region.total++;
    s.type.total++;

    const qid = qidByEntityId.get(row.entity_id);
    if (!qid) {
      counts.ruleE++;
      s.era.noCauseRow++;
      s.region.noCauseRow++;
      s.type.noCauseRow++;
      continue;
    }
    const change = changeById.get(row.change_id);
    if (!change) throw new Error(`sample change missing from changes table: ${row.change_id}`);
    const facts = factsByQid.get(qid);
    if (!facts) {
      counts.fetchFail++;
      counts.ruleE++;
      s.era.noCauseRow++;
      s.region.noCauseRow++;
      s.type.noCauseRow++;
      continue;
    }

    const recordCause = (
      cause_type: ChangeCauseRecord['cause_type'],
      mechanism: ChangeCauseRecord['mechanism'],
      causal_status: ChangeCauseRecord['causal_status'],
      research_status: ChangeCauseRecord['research_status'],
      confidence: number,
      notes_short: string | null,
    ): ChangeCauseRecord => {
      const rec: ChangeCauseRecord = {
        change_cause_id: `cause:${row.change_id}`,
        change_id: row.change_id,
        event_id: null,
        cause_type,
        mechanism,
        causal_status,
        confidence,
        research_status,
        notes_short,
      };
      causes.push(rec);
      return rec;
    };
    const recordEvidence = (
      causeId: string,
      role: SourceEvidenceRecord['evidence_role'],
      verification: SourceEvidenceRecord['verification_status'],
      evidenceText: string,
    ): void => {
      evidence.push({
        evidence_id: `evidence:cause:${row.change_id}:1`,
        linked_record_type: 'cause',
        linked_record_id: causeId,
        source_type: 'WIKIDATA',
        source_title: facts.label ?? qid,
        source_url: `https://www.wikidata.org/wiki/${qid}`,
        source_id: qid,
        evidence_role: role,
        evidence_text: evidenceText,
        retrieved_at: facts.fetchedAt,
        verification_status: verification,
        confidence: 0.8,
      });
    };

    if (row.change_type === 'OBSERVATION_END') {
      // Rule a/b: only a P576 year matching the ending observation's valid_from counts.
      const fromObs = change.from_observation_id ? obsById.get(change.from_observation_id) : undefined;
      const fromYear = fromObs ? fromObs.valid_from : null;
      const match =
        fromYear !== null && !facts.isHuman
          ? facts.dissolved.find((d) => d.precision >= 9 && d.year === fromYear)
          : undefined;
      if (match) {
        const causeId = `cause:${row.change_id}`;
        recordCause(
          'DISSOLUTION',
          'STATE_DISSOLUTION',
          'PROBABLE',
          'SEARCHED_SOURCE_FOUND',
          0.6,
          `Wikidata: dissolved/abolished in ${match.year}.`,
        );
        const qual = qualifiersText(match.statement);
        let text =
          `P576 (dissolved/abolished) on ${qid}: ` +
          `${snakValueText(match.statement.mainsnak)}` +
          ` [rank ${match.statement.rank ?? 'normal'}]`;
        if (qual) text += `; qualifiers: ${qual}`;
        const succ = facts.p1366[0];
        if (succ) {
          const succLabel = factsByQid.get(succ)?.label ?? null;
          text += `; P1366 (replaced by): ${succ}${succLabel ? ` "${succLabel}"` : ''}`;
        }
        recordEvidence(causeId, 'SUPPORTS_CAUSE', 'PROBABLE', text);
        counts.ruleA++;
        s.era.probable++;
        s.region.probable++;
        s.type.probable++;
      } else {
        recordCause(
          'UNKNOWN',
          'UNKNOWN',
          'UNKNOWN',
          'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
          0,
          'No Wikidata dissolution claim matches the observation end year.',
        );
        counts.ruleB++;
        s.era.unknown++;
        s.region.unknown++;
        s.type.unknown++;
      }
    } else if (row.change_type === 'APPEARANCE') {
      // Rule c/d: state-succession links into this entity — evidence only.
      const linkDescs: string[] = [];
      const reverse = (reverseP1366.get(qid) ?? []).filter((r) => r.qid !== qid);
      for (const r of reverse) {
        linkDescs.push(
          `${r.qid}${r.label ? ` "${r.label}"` : ''} P1366 (replaced by) -> ${qid}`,
        );
      }
      const p1365InRegistry = facts.p1365.filter(
        (p) => registryQids.has(p) && !facts.isHuman,
      );
      for (const p of p1365InRegistry) {
        const pLabel = factsByQid.get(p)?.label ?? null;
        linkDescs.push(`${qid} P1365 (replaces) -> ${p}${pLabel ? ` "${pLabel}"` : ''}`);
      }
      if (linkDescs.length > 0) {
        const causeId = `cause:${row.change_id}`;
        recordCause(
          'UNKNOWN',
          'UNKNOWN',
          'UNKNOWN',
          'REQUIRES_MANUAL_REVIEW',
          0,
          `State-succession claim found (${linkDescs.join('; ')}); requires manual review before any causal claim.`,
        );
        recordEvidence(causeId, 'BACKGROUND_ONLY', 'UNVERIFIED', linkDescs.join('; '));
        counts.ruleC++;
        s.era.unknown++;
        s.region.unknown++;
        s.type.unknown++;
      } else {
        recordCause(
          'UNKNOWN',
          'UNKNOWN',
          'UNKNOWN',
          'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
          0,
          'No direct state-succession claim found.',
        );
        counts.ruleD++;
        s.era.unknown++;
        s.region.unknown++;
        s.type.unknown++;
      }
    } else {
      // Rule e (and any other territorial/structural type): no cause row.
      counts.ruleE++;
      s.era.noCauseRow++;
      s.region.noCauseRow++;
      s.type.noCauseRow++;
    }
  }

  // 4. Coverage metrics.
  const statusCounts = { CONFIRMED: 0, PROBABLE: 0, DISPUTED: 0, UNKNOWN: 0 };
  for (const c of causes) {
    if (c.causal_status in statusCounts) {
      statusCounts[c.causal_status as keyof typeof statusCounts]++;
    }
  }
  const researched = sample.length - unresearchable;
  const causeCoveragePct =
    researched > 0 ? Math.round((causes.length / researched) * 1000) / 10 : 0;
  const sourceCoveragePct =
    causes.length > 0 ? Math.round((evidence.length / causes.length) * 1000) / 10 : 0;
  const strataOut = (m: Map<string, Stratum>): Record<string, Stratum> =>
    Object.fromEntries([...m.entries()].sort(([a], [b]) => a.localeCompare(b)));

  const coverage = {
    version: 1 as const,
    generatedAt: new Date().toISOString(),
    sample: { size: sample.length, unresearchable },
    statuses: statusCounts,
    // Denominators: causes among researchable rows; evidence among cause rows.
    causeCoveragePct,
    sourceCoveragePct,
    byEra: strataOut(strata.byEra),
    byRegion: strataOut(strata.byRegion),
    byChangeType: strataOut(strata.byChangeType),
  };

  // 5. Compile-level validation against the schema types + write artifacts.
  const causesTable: TableFile<ChangeCauseRecord> = {
    version: 1,
    generatedAt: coverage.generatedAt,
    table: causes,
  };
  const evidenceTable: TableFile<SourceEvidenceRecord> = {
    version: 1,
    generatedAt: coverage.generatedAt,
    table: evidence,
  };
  writeFileSync(join(OUT_DIR, 'change-causes.json'), JSON.stringify(causesTable, null, 2));
  writeFileSync(join(OUT_DIR, 'source-evidence.json'), JSON.stringify(evidenceTable, null, 2));
  writeFileSync(join(OUT_DIR, 'poc-coverage.json'), JSON.stringify(coverage, null, 2));

  // 6. Exact counts to stdout.
  console.log('---');
  console.log(`rule a (OBSERVATION_END + P576 year match -> DISSOLUTION/PROBABLE): ${counts.ruleA}`);
  console.log(`rule b (OBSERVATION_END no P576 match -> UNKNOWN): ${counts.ruleB}`);
  console.log(`rule c (APPEARANCE state-succession link -> REQUIRES_MANUAL_REVIEW): ${counts.ruleC}`);
  console.log(`rule d (APPEARANCE no succession link -> UNKNOWN): ${counts.ruleD}`);
  console.log(`rule e (EXPANSION/CONTRACTION/MIXED_CHANGE, no cause row): ${counts.ruleE}`);
  console.log(`fetch failures (graceful, no cause row, counted in rule e): ${counts.fetchFail}`);
  console.log(`P31=Q5 sanity guard triggered: ${guardHumanCount}`);
  console.log(`cause rows: ${causes.length}`);
  console.log(`causal_status counts: CONFIRMED=${statusCounts.CONFIRMED}, PROBABLE=${statusCounts.PROBABLE}, DISPUTED=${statusCounts.DISPUTED}, UNKNOWN=${statusCounts.UNKNOWN}`);
  console.log(`evidence rows: ${evidence.length}`);
  console.log(`causeCoveragePct: ${coverage.causeCoveragePct}, sourceCoveragePct: ${coverage.sourceCoveragePct}`);
  console.log('wrote change-causes.json, source-evidence.json, poc-coverage.json');
}

void main();
