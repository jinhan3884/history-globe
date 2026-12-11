/**
 * WO-N3 Stream C retrieval — Wikidata statements with qualifiers + references.
 *
 * Entity claim JSONs come from the existing cache data/change-cause/cache/wikidata/<QID>.json
 * (wbgetentities format: { qid, fetchedAt, entity: { id, labels, claims } }).
 * If a QID is not cached, it is fetched once via wbgetentities and stored in the
 * same cache directory so runs stay idempotent.
 *
 * Property families extracted (PIDs documented per WO-N3 spec):
 *   P571  inception (point date on mainsnak)
 *   P576  dissolved / abolished / demolished (point date)
 *   P1365 replaces / is replaced by           (item value; the subject absorbed it)
 *   P1366 replaced by                         (item value; what absorbed the subject)
 *   P155  predecessor                         (item value; structural transition fact)
 *   P156  successor                           (item value; structural transition fact)
 *   P36   capital                             (item value, usually with P580/P582 window)
 * Qualifier PIDs read for dating:
 *   P580 start time, P582 end time, P585 point in time.
 *
 * Exported: extractStatements(entityDoc, { from, to, subjectEntityId, qid })
 *   -> HistoricalFact rows (extended with reference counts + qualifier strings).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HistoricalFact } from '../../src/research/workspace';
import { fetchJsonRateLimited } from './retrieve-wikipedia-history';

const WIKIDATA_CACHE_DIR = 'data/change-cause/cache/wikidata';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';

/**
 * WO-N5 §3: no fixed property whitelist. Every statement family present on
 * the item is inspected; relevance to the Entity–Time scope is decided by
 * actual temporal semantics, not by a fixed PID list:
 *   - undated statements are kept (identity/background facts, uncertainty retained);
 *   - dated statements are kept when their validity overlaps the interval
 *     (half-width retained as an operational bound);
 *   - dated statements outside the scope are excluded with a recorded reason —
 *     never silently discarded (WO-N5 §1.2);
 *   - external-id statements are excluded as identifier plumbing, not facts.
 */
export const INTERVAL_HALF_WIDTH = 20;

export interface ExtractionStats {
  /** Claims inspected (value snaks only, external ids excluded). */
  inspected: number;
  /** Claims excluded as external identifiers. */
  excludedExternalId: number;
  /** Dated claims excluded because their validity lies outside the interval scope. */
  excludedOutOfInterval: number;
  /** Claims accepted into the fact rows. */
  accepted: number;
}

// ---------------------------------------------------------------------------
// Wikidata claim JSON types (subset of the wbgetentities format)
export interface WikidataSnak {
  snaktype?: string;
  property?: string;
  /** wbgetentities formatversion=2 supplies the property datatype on mainsnaks. */
  datatype?: string;
  datavalue?: { value?: unknown; type?: string };
}

export interface WikidataClaim {
  mainsnak?: WikidataSnak;
  rank?: string;
  qualifiers?: Record<string, WikidataSnak[]>;
  'qualifiers-order'?: string[];
  references?: unknown[];
}

export interface WikidataEntityDoc {
  id?: string;
  labels?: Record<string, { language?: string; value?: string }>;
  claims?: Record<string, WikidataClaim[]>;
}

export interface WikidataStatementRow extends HistoricalFact {
  /** Number of reference blocks attached to the statement (0 = unsourced). */
  references: number;
  /** Human-readable qualifier summary, e.g. ["P580=-0550 (year)", "P1480=Q5727902"]. */
  qualifiers: string[];
}

// ---------------------------------------------------------------------------
// Wikidata time handling
// ---------------------------------------------------------------------------

const PRECISION_LABELS: Record<number, string> = {
  11: 'day', 10: 'month', 9: 'year', 8: 'decade', 7: 'century', 6: 'millennium',
};

interface ParsedTime {
  year: number;
  precision: number;
  /** Inclusive [from, to] year span implied by the precision (century -> 100-year span). */
  rangeFrom: number;
  rangeTo: number;
}

/** Parse a Wikidata ISO time snak like "-0550-00-00T00:00:00Z" (precision 9 = year). */
function parseWikidataTime(time: string, precision: number): ParsedTime | null {
  const sign = time.startsWith('-') ? -1 : 1;
  const digits = time.replace(/^[+-]/, '').slice(0, 4);
  const base = Number.parseInt(digits, 10);
  if (Number.isNaN(base)) return null;
  const year = sign * base;
  let span = 0;
  if (precision === 7) span = 99; // century
  else if (precision === 8) span = 9; // decade
  else if (precision === 6) span = 999; // millennium
  return { year, precision, rangeFrom: year, rangeTo: year + span };
}

function parseTimeSnak(snak: WikidataSnak | undefined): ParsedTime | null {
  const value = snak?.datavalue?.value;
  if (typeof value !== 'object' || value === null) return null;
  if (!('time' in value) || !('precision' in value)) return null;
  const time = value.time;
  const precision = value.precision;
  if (typeof time !== 'string' || typeof precision !== 'number') return null;
  return parseWikidataTime(time, precision);
}

function parseItemSnak(snak: WikidataSnak | undefined): string | null {
  const value = snak?.datavalue?.value;
  if (typeof value !== 'object' || value === null) return null;
  if (!('id' in value)) return null;
  const id = value.id;
  return typeof id === 'string' ? id : null;
}

/** Qualifier summary strings; time qualifiers rendered as their parsed year. */
function summarizeQualifiers(claim: WikidataClaim): string[] {
  const out: string[] = [];
  for (const [pid, snaks] of Object.entries(claim.qualifiers ?? {})) {
    for (const snak of snaks) {
      const time = parseTimeSnak(snak);
      if (time) {
        out.push(`${pid}=${time.year} (${PRECISION_LABELS[time.precision] ?? `precision ${time.precision}`})`);
      } else {
        const item = parseItemSnak(snak);
        out.push(item ? `${pid}=${item}` : `${pid}=<${snak.snaktype ?? 'unknown'}>`);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Statement extraction
// ---------------------------------------------------------------------------

export interface ExtractOptions {
  subjectEntityId: string;
  qid: string;
  from: number | null;
  to: number | null;
}

export interface ExtractionResult {
  rows: WikidataStatementRow[];
  stats: ExtractionStats;
}

function overlapsInterval(row: { valid_from: number | null; valid_to: number | null }, from: number, to: number): boolean {
  const f = row.valid_from ?? row.valid_to ?? Number.NEGATIVE_INFINITY;
  const t = row.valid_to ?? row.valid_from ?? Number.POSITIVE_INFINITY;
  return f <= to + INTERVAL_HALF_WIDTH && t >= from - INTERVAL_HALF_WIDTH;
}

/**
 * Extract HistoricalFact rows from EVERY statement family on the item
 * (WO-N5 §3 — no fixed PID whitelist). See the module-header policy comment.
 * External-id claims are identifier plumbing; dated out-of-scope claims are
 * excluded with a recorded count (stats), never silently dropped.
 */
export function extractStatements(entityDoc: WikidataEntityDoc, opts: ExtractOptions): ExtractionResult {
  const rows: WikidataStatementRow[] = [];
  const stats: ExtractionStats = {
    inspected: 0,
    excludedExternalId: 0,
    excludedOutOfInterval: 0,
    accepted: 0,
  };
  const { subjectEntityId, qid } = opts;
  const hasInterval = opts.from !== null && opts.to !== null;
  const from = opts.from ?? Number.NEGATIVE_INFINITY;
  const to = opts.to ?? Number.POSITIVE_INFINITY;

  for (const [pid, claims] of Object.entries(entityDoc.claims ?? {})) {
    claims.forEach((claim, ordinal) => {
      const mainsnak = claim.mainsnak;
      if (!mainsnak || mainsnak.snaktype !== 'value') return;
      if (mainsnak.datatype === 'external-id') {
        stats.excludedExternalId += 1;
        return;
      }
      stats.inspected += 1;
      const references = claim.references?.length ?? 0;
      const qualifiers = summarizeQualifiers(claim);
      const linked = parseItemSnak(mainsnak);
      const point = parseTimeSnak(mainsnak);
      const qStart = parseTimeSnak(claim.qualifiers?.P580?.[0]);
      const qEnd = parseTimeSnak(claim.qualifiers?.P582?.[0]);
      const qPoint = parseTimeSnak(claim.qualifiers?.P585?.[0]);
      const valid_from = qStart?.rangeFrom ?? qPoint?.year ?? point?.year ?? null;
      const valid_to = qEnd?.rangeTo ?? qPoint?.year ?? point?.year ?? null;

      // Undated statements stay in scope (uncertainty retained). Dated
      // statements must overlap the interval (operational half-width bound).
      if (hasInterval && valid_from !== null && valid_to !== null && !overlapsInterval({ valid_from, valid_to }, from, to)) {
        stats.excludedOutOfInterval += 1;
        return;
      }

      const value = linked ?? (point ? `${point.year}` : JSON.stringify(mainsnak.datavalue?.value ?? null));
      const precision = point?.precision ?? qStart?.precision ?? qEnd?.precision ?? null;
      const factId = `wd:${qid}:${pid}:${ordinal + 1}`;
      stats.accepted += 1;
      rows.push({
        fact_id: factId,
        subject_entity_id: subjectEntityId,
        fact_type: 'WIKIDATA_STATEMENT',
        predicate: pid,
        value,
        linked_entity_id: linked,
        event_id: null,
        valid_from,
        valid_to,
        date_precision: precision === null ? null : (PRECISION_LABELS[precision] ?? `precision ${precision}`),
        geographic_scope: null,
        source_evidence_ids: [`${qid}#${pid}#${ordinal + 1}`],
        source_status: references > 0 ? 'CONFIRMED' : 'UNSOURCED',
        confidence: references > 0 ? 0.9 : 0.7,
        references,
        qualifiers,
      });
    });
  }
  return { rows, stats };
}

// ---------------------------------------------------------------------------
// Entity document loading (cache-first, wbgetentities fallback)
// ---------------------------------------------------------------------------

interface WikidataCacheFile {
  qid?: string;
  fetchedAt?: string;
  entity?: WikidataEntityDoc;
  entities?: Record<string, WikidataEntityDoc>;
  error?: string;
  errorInfo?: string;
}

function readCachedEntity(qid: string): WikidataEntityDoc | null {
  const path = join(WIKIDATA_CACHE_DIR, `${qid}.json`);
  if (!existsSync(path)) return null;
  try {
    // Cache files are written by this pipeline or its WO-N1 predecessor; shape is trusted.
    const parsed: WikidataCacheFile = JSON.parse(readFileSync(path, 'utf8'));
    if (parsed.entity) return parsed.entity;
    if (parsed.entities && typeof parsed.entities === 'object') return parsed.entities[qid] ?? null;
    return null;
  } catch {
    return null;
  }
}

async function fetchAndCacheEntity(qid: string): Promise<WikidataEntityDoc> {
  const url = `${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(qid)}&props=claims%7Clabels&languages=en&format=json&formatversion=2`;
  // Trusted Wikidata API shape; error/entity fields are validated explicitly below.
  const parsed = await fetchJsonRateLimited<WikidataCacheFile & { error?: { info?: string } }>(url);
  if (parsed.error) throw new Error(`wbgetentities ${qid}: ${parsed.error.info ?? 'API error'}`);
  const entity = parsed.entities?.[qid];
  if (!entity) throw new Error(`wbgetentities ${qid}: no entity in response`);
  mkdirSync(WIKIDATA_CACHE_DIR, { recursive: true });
  const cacheFile: WikidataCacheFile = { qid, fetchedAt: new Date().toISOString(), entity };
  writeFileSync(join(WIKIDATA_CACHE_DIR, `${qid}.json`), JSON.stringify(cacheFile, null, 1));
  return entity;
}

/** Cache-first entity loader; only uncached QIDs hit the network (rate-limited, one retry). */
export async function loadWikidataEntity(qid: string): Promise<WikidataEntityDoc> {
  const cached = readCachedEntity(qid);
  if (cached) return cached;
  return fetchAndCacheEntity(qid);
}
