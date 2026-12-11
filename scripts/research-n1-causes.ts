/**
 * WO-N1 — Historical narrative research & completion (Cause/Driver/Evidence/Event).
 *
 * Real source research for the 200-change PoC sample (WO §5/§6):
 *  - Wikidata SPARQL (P710 participant / P607 conflict) candidate discovery per entity QID
 *  - candidate filtering: TIME / ENTITY / OUTCOME (Wikipedia extract) / GEOGRAPHY (best effort)
 *  - classification from event label + instance-of labels (wbgetentities claims)
 *  - driver pass over the winning extract (explicit motivation statements only)
 *
 * Causal-safety rules (WO §14): temporal overlap is NEVER sufficient; the automated
 * pass never sets causal_status CONFIRMED (max PROBABLE); APPEARANCE/OBSERVATION_END
 * are dataset boundaries; every asserted claim carries stored verbatim evidence.
 *
 * Idempotent: network responses cached under data/change-cause/cache/n1/; entity
 * claims reuse the WO-C1 cache at data/change-cause/cache/wikidata/<QID>.json.
 *
 * Usage: npx tsx scripts/research-n1-causes.ts            (full 200)
 *        N1_LIMIT=5 npx tsx scripts/research-n1-causes.ts (smoke: first 5 changes)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  ChangeCauseRecord,
  ChangeRecord,
  DriverRecord,
  EntityRecord,
  EventRecord,
  Mechanism,
  ObservationRecord,
  SourceEvidenceRecord,
  DriverType,
  ResearchStatus,
} from '../src/changeCause/types';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const OUT_DIR = 'data/change-cause';
const CACHE_DIR = join(ROOT, OUT_DIR, 'cache', 'n1');
const WD_C1_CACHE = join(OUT_DIR, 'cache', 'wikidata');
const LIMIT = Number(process.env.N1_LIMIT ?? '0');
const UA = 'ProjectAlexandria-WO-N1-research/0.1 (local research harness; contact: repository maintainer)';
const REQUEST_GAP_MS = 2000;
const RETRY_BACKOFF_MS = 6000;
const MAX_CAUSES_PER_CHANGE = 3;
const MAX_CANDIDATE_FETCHES = 10;

const entitiesByEntityId = new Map<string, EntityRecord>(loadTable<EntityRecord>('entities.json').map((e) => [e.entity_id, e]));
// Baseline: the 18 C1 rows (BACKGROUND_ONLY/UNVERIFIED). N1-generated rows are
// regenerated each run; content-key dedupe below keeps reruns idempotent.
const existingEvidence: SourceEvidenceRecord[] = loadTable<SourceEvidenceRecord>('source-evidence.json')
  .filter((e) => e.verification_status === 'UNVERIFIED' && e.evidence_role === 'BACKGROUND_ONLY');
const pick = process.env.N1_PICK ?? '';
const pocAll = readJson<{ sample: PocRow[] }>(join(ROOT, OUT_DIR, 'poc-sample.json')).sample;
const picked = pick.length > 0 ? pocAll.filter((row) => pick.split(',').includes(row.change_id)) : [];
const target = picked.length > 0 ? picked : (LIMIT > 0 ? pocAll.slice(0, LIMIT) : pocAll);

interface DbTable<T> { version: number; generatedAt: string; table: T[] }

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function loadTable<T>(file: string): T[] {
  const parsed = readJson<{ table?: T[] } | T[]>(join(ROOT, OUT_DIR, file));
  return Array.isArray(parsed) ? parsed : parsed.table ?? [];
}

function writeTable<T>(file: string, table: T[]): void {
  const payload = { version: 1, generatedAt: new Date().toISOString(), table };
  writeFileSync(join(ROOT, OUT_DIR, file), JSON.stringify(payload, null, 2));
}

// ---------------------------------------------------------------------------
// Wikidata response shapes (formatversion=2) with runtime-narrowed access
// ---------------------------------------------------------------------------

interface WdStatement { mainsnak: { snaktype: string; property: string; datavalue?: { value: unknown; type: string } } }
interface WdEntity {
  id?: string;
  labels?: Record<string, { value: string }>;
  claims?: Record<string, WdStatement[]>;
  sitelinks?: Record<string, { title: string }>;
}

function wdYearOfTime(time: string): number | null {
  const m = /^([+-])(\d{1,16})-/.exec(time);
  if (m === null) return null;
  return m[1] === '-' ? -Number(m[2]) : Number(m[2]);
}

function claimYear(statement: WdStatement): number | null {
  const value = statement.mainsnak.datavalue?.value;
  if (typeof value !== 'object' || value === null || !('time' in value)) return null;
  const time = (value as { time?: unknown }).time;
  return typeof time === 'string' ? wdYearOfTime(time) : null;
}

function claimQids(claims: Record<string, WdStatement[]> | undefined, property: string): string[] {
  const out: string[] = [];
  for (const statement of claims?.[property] ?? []) {
    const value = statement.mainsnak.datavalue?.value;
    if (typeof value === 'object' && value !== null && 'id' in value) {
      const id = (value as { id?: unknown }).id;
      if (typeof id === 'string' && /^Q\d+$/.test(id)) out.push(id);
    }
  }
  return out;
}

function claimTimeValue(claims: Record<string, WdStatement[]> | undefined, property: string): string | null {
  const statement = claims?.[property]?.[0];
  if (statement === undefined) return null;
  const value = statement.mainsnak.datavalue?.value;
  if (typeof value === 'object' && value !== null && 'time' in value && typeof (value as { time?: unknown }).time === 'string') {
    return (value as { time: string }).time;
  }
  return null;
}

function yearOfIso(iso: string): number | null {
  const m = /^([+-]?\d{1,16})/.exec(iso);
  return m === null ? null : Number(m[1]);
}

function qidFromUri(uri: string): string {
  return uri.slice(uri.lastIndexOf('/') + 1);
}

// ---------------------------------------------------------------------------
// Network layer — disk cache, politeness (~1 req / 2s), one retry on 429/5xx
// ---------------------------------------------------------------------------

let networkCalls = 0;

function sleep(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

mkdirSync(CACHE_DIR, { recursive: true });

async function fetchJsonCached(url: string, cacheName: string): Promise<unknown> {
  const cachePath = join(CACHE_DIR, cacheName);
  if (existsSync(cachePath)) {
    try {
      return JSON.parse(readFileSync(cachePath, 'utf8')) as unknown;
    } catch {
      // corrupt cache entry: refetch below
    }
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    networkCalls += 1;
    await sleep(2000);
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if ((res.status === 429 || res.status >= 500) && attempt === 0) {
      await sleep(6000);
      continue;
    }
    if (res.status === 404) {
      writeFileSync(cachePath, JSON.stringify({ notFound: true }));
      return { notFound: true };
    }
    const text = await res.text();
    try {
      writeFileSync(cachePath, text);
      return JSON.parse(text) as unknown;
    } catch {
      return { parseError: text.slice(0, 200) };
    }
  }
  return { fetchFailed: true };
}

function entitiesFromBody(body: unknown): Record<string, WdEntity> {
  if (typeof body === 'object' && body !== null && 'entities' in body) {
    const entities = (body as { entities?: unknown }).entities;
    if (typeof entities === 'object' && entities !== null) {
      return entities as Record<string, WdEntity>;
    }
  }
  return {};
}

async function wbgetEntitiesBatch(ids: string[], props: string, cacheName: string): Promise<Record<string, WdEntity>> {
  const url =
    'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&formatversion=2' +
    '&ids=' + encodeURIComponent(ids.join('|')) +
    '&props=' + encodeURIComponent(props) +
    '&languages=en&sitefilter=enwiki';
  const body = await fetchJsonCached(url, cacheName);
  if (typeof body === 'object' && body !== null && 'entities' in body) {
    const entities = (body as { entities?: unknown }).entities;
    if (typeof entities === 'object' && entities !== null) return entities as Record<string, WdEntity>;
  }
  return {};
}

interface SparqlHit { eventQid: string; eventLabel: string | null; year: number | null }

function parseSparqlHits(raw: unknown): SparqlHit[] {
  if (typeof raw !== 'object' || raw === null || !('results' in raw)) return [];
  const results = (raw as { results?: { bindings?: unknown } }).results;
  const bindings = results?.bindings;
  if (!Array.isArray(bindings)) return [];
  const hits: SparqlHit[] = [];
  for (const binding of bindings) {
    if (typeof binding !== 'object' || binding === null) continue;
    const eventUri = (binding as { event?: { value?: unknown } }).event?.value;
    if (typeof eventUri !== 'string') continue;
    const label = (binding as { eventLabel?: { value?: unknown } }).eventLabel?.value;
    const date = (binding as { date?: { value?: unknown } }).date?.value;
    hits.push({
      eventQid: qidFromUri(eventUri),
      eventLabel: typeof label === 'string' ? label : null,
      year: typeof date === 'string' ? yearOfIso(date) : null,
    });
  }
  return hits;
}

/** WO §6 step 3 — candidate discovery: P710 participant / P607 conflict events per entity QID. */
async function sparqlCandidates(qid: string): Promise<SparqlHit[]> {
  const cachePath = join(CACHE_DIR, `sparql-${qid}.json`);
  if (existsSync(cachePath)) return parseSparqlHits(readJson<unknown>(cachePath));
  const query =
    'SELECT DISTINCT ?event ?eventLabel ?date WHERE { ?event (wdt:P710|wdt:P607) wd:' + qid +
    ' . OPTIONAL { ?event wdt:P585|wdt:P580 ?date } } LIMIT 200';
  const url = 'https://query.wikidata.org/sparql?query=' + encodeURIComponent(query) + '&format=json';
  let body: unknown = { fetchFailed: true };
  for (let attempt = 0; attempt < 2; attempt++) {
    networkCalls += 1;
    await sleep(REQUEST_GAP_MS);
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' },
    });
    if ((res.status === 429 || res.status >= 500) && attempt === 0) {
      await sleep(RETRY_BACKOFF_MS);
      continue;
    }
    body = await res.json();
    break;
  }
  writeFileSync(cachePath, JSON.stringify(body));
  return parseSparqlHits(body);
}

function wikiSummaryUrl(title: string): string {
  return 'https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_'));
}

/** Fetch an event's English Wikipedia summary; returns extract + canonical URL or null. */
async function wikipediaSummary(enwikiTitle: string, eventQid: string): Promise<{ extract: string; url: string } | null> {
  const body = await fetchJsonCached(wikiSummaryUrl(enwikiTitle), `wiki-${eventQid}.json`);
  if (typeof body === 'object' && body !== null && 'extract' in body) {
    const extract = (body as { extract?: unknown }).extract;
    if (typeof extract === 'string' && extract.length > 0) {
      return { extract, url: `https://en.wikipedia.org/wiki/${enwikiTitle.replace(/ /g, '_')}` };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Shared Wikidata label resolution (P31 instance-of / P276 location labels)
// ---------------------------------------------------------------------------

const labelTablePath = join(CACHE_DIR, 'labels.json');
const labelTable: Record<string, string> = existsSync(labelTablePath)
  ? readJson<Record<string, string>>(labelTablePath)
  : {};
const labelQueue = new Map<string, true>();

function requestLabel(qid: string): void {
  if (qid.startsWith('Q') && labelTable[qid] === undefined) labelQueue.set(qid, true);
}

function labelOf(qid: string): string | null {
  return labelTable[qid] ?? null;
}

async function flushLabels(): Promise<void> {
  const pending = [...labelQueue.keys()];
  labelQueue.clear();
  for (let i = 0; i < pending.length; i += 50) {
    const batch = pending.slice(i, i + 50);
    const entities = await wbgetEntitiesBatch(batch, 'labels', `labels-batch-${Math.floor(i / 50)}.json`);
    for (const qid of batch) {
      labelTable[qid] = entities[qid]?.labels?.en?.value ?? qid;
    }
  }
  if (pending.length > 0) writeFileSync(labelTablePath, JSON.stringify(labelTable));
}

// ---------------------------------------------------------------------------
// Event lookup — cached wbgetentities per event QID (labels + claims + sitelinks)
// ---------------------------------------------------------------------------

async function eventEntity(eventQid: string): Promise<WdEntity | null> {
  const entities = await wbgetEntitiesBatch([eventQid], 'labels|claims|sitelinks', `entity-${eventQid}.json`);
  return entities[eventQid] ?? null;
}

// ---------------------------------------------------------------------------
// WO-N1 record types (mirrors src/changeCause/types.ts)
// ---------------------------------------------------------------------------

type CauseType = ChangeCauseRecord['cause_type'];
type DriverStatus = 'SUPPORTED' | 'PROBABLE' | 'DISPUTED' | 'UNKNOWN';
type CausalStatus = 'CONFIRMED' | 'PROBABLE' | 'DISPUTED' | 'UNKNOWN';

interface DriverRecordLike {
  driver_id: string;
  change_cause_id: string;
  driver_type: DriverType;
  driver_summary: string | null;
  driver_status: 'SUPPORTED' | 'PROBABLE' | 'DISPUTED' | 'UNKNOWN';
  confidence: number;
  source_evidence_ids: string[];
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

// ---------------------------------------------------------------------------
// Outcome keyword check (WO §6c)
// ---------------------------------------------------------------------------

const OUTCOME_KEYWORDS = [
  'ceded', 'cession', 'annexed', 'annexation', 'conquered', 'conquest', 'acquired',
  'transferred', 'treaty', 'partition', 'independence', 'unified', 'unification',
  'dissolved', 'dissolution', 'absorbed', 'seceded', 'succession', 'territory', 'borders',
] as const;

interface OutcomeHit { keyword: string; snippet: string }

/** First territorial/political-outcome keyword in the extract, with a <=300-char verbatim window. */
function outcomeSnippet(extract: string): { keyword: string; snippet: string } | null {
  const lower = extract.toLowerCase();
  for (const keyword of OUTCOME_KEYWORDS) {
    const idx = lower.indexOf(keyword);
    if (idx < 0) continue;
    const start = Math.max(0, idx - 120);
    const end = Math.min(extract.length, idx + 150);
    return {
      keyword,
      snippet: extract.slice(start, end).replace(/\s+/g, ' ').trim().slice(0, 300),
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Classification (WO §5) — by event label and instance-of labels
// ---------------------------------------------------------------------------

function classifyEvent(eventLabelText: string, extract: string): { causeType: CauseType; mechanism: Mechanism; eventType: string } {
  const t = eventLabelText.toLowerCase();
  const extractHasBorder = extract.toLowerCase().includes('border');
  if (/\bannexation\b|\bannexed\b/.test(t)) return { causeType: 'ANNEXATION', mechanism: 'POLITICAL_INCORPORATION', eventType: 'ANNEXATION' };
  if (/dissolution|dissolved/.test(t)) return { causeType: 'DISSOLUTION', mechanism: 'STATE_DISSOLUTION', eventType: 'DISSOLUTION' };
  if (/partition/.test(t)) return { causeType: 'PARTITION', mechanism: 'STATE_SPLIT', eventType: 'PARTITION' };
  if (/\bindependence\b/.test(t)) return { causeType: 'INDEPENDENCE', mechanism: 'INDEPENDENCE', eventType: 'INDEPENDENCE' };
  if (/\bsecession\b|\bseceded\b/.test(t)) return { causeType: 'SECESSION', mechanism: 'INDEPENDENCE', eventType: 'SECESSION' };
  if (/\bunification\b|\bfederation\b/.test(t)) return { causeType: 'UNIFICATION', mechanism: 'STATE_MERGER', eventType: 'UNIFICATION' };
  if (/\bsuccession\b/.test(t)) return { causeType: 'SUCCESSION', mechanism: 'INHERITANCE', eventType: 'SUCCESSION' };
  if (/\bcivil war\b/.test(t)) return { causeType: 'CIVIL_WAR', mechanism: 'OTHER', eventType: 'CIVIL_WAR' };
  if (/\brevolution\b|\buprising\b|\brebellion\b/.test(t)) return { causeType: 'REVOLUTION', mechanism: 'OTHER', eventType: 'REVOLUTION' };
  if (/\btreaty\b|\baccord\b|\bcongress of\b|\bpeace of\b/.test(t)) {
    return { causeType: 'TREATY_CESSION', mechanism: extractHasBorder ? 'BOUNDARY_SETTLEMENT' : 'TERRITORIAL_CESSION', eventType: 'TREATY' };
  }
  if (/\bbattle\b|\bsiege\b/.test(t)) return { causeType: 'WAR_CONQUEST', mechanism: 'TERRITORIAL_ACQUISITION', eventType: 'BATTLE' };
  if (/\bwar\b|\bconquest\b|\bcampaign\b|\bcrusade\b|\breconquest\b|\boccupation\b|\bconflict\b|\binvasion\b/.test(t)) {
    return { causeType: 'WAR_CONQUEST', mechanism: 'TERRITORIAL_ACQUISITION', eventType: 'WAR' };
  }
  return { causeType: 'OTHER', mechanism: 'OTHER', eventType: 'OTHER' };
}

// ---------------------------------------------------------------------------
// Driver pass (WO §4) — explicit motivation statements in the winning extract only
// ---------------------------------------------------------------------------

const DRIVER_PATTERNS: Array<{ phrase: RegExp; status: 'SUPPORTED' | 'PROBABLE' }> = [
  { phrase: /\bin order to\b/i, status: 'SUPPORTED' },
  { phrase: /\baimed at\b/i, status: 'SUPPORTED' },
  { phrase: /\bsought to\b/i, status: 'SUPPORTED' },
  { phrase: /\bmotivated by\b/i, status: 'PROBABLE' },
  { phrase: /\bdriven by\b/i, status: 'PROBABLE' },
];

function driverTypeFromClause(clause: string): DriverType {
  if (/security|defen[cs]e|defend|threat/.test(clause)) return 'STRATEGIC_SECURITY';
  if (/trade|econom|commerc|market|tariff/.test(clause)) return 'ECONOMIC';
  if (/religio|faith|church|christian|muslim|catholic|protestant|islam/.test(clause)) return 'RELIGIOUS';
  if (/dynast|inherit|crown|throne|heir/.test(clause)) return 'DYNASTIC';
  if (/coloni/.test(clause)) return 'COLONIAL';
  if (/revolt|rebellion|instability|uprising/.test(clause)) return 'INTERNAL_INSTABILITY';
  if (/ethnic|nationalis|national/.test(clause)) return 'ETHNIC_NATIONAL';
  if (/resource|gold|silver|oil|mineral/.test(clause)) return 'RESOURCE';
  return 'POLITICAL';
}

function extractDriver(extract: string): { type: DriverType; summary: string; status: 'SUPPORTED' | 'PROBABLE' } | null {
  for (const pattern of DRIVER_PATTERNS) {
    const match = new RegExp(`.{0,140}${pattern.phrase.source}.{0,160}`, 'i').exec(extract);
    if (match === null) continue;
    const clause = match[0].replace(/\s+/g, ' ').trim().slice(0, 160);
    return { type: driverTypeFromClause(clause.toLowerCase()), summary: clause, status: pattern.status };
  }
  return null;
}


// ---------------------------------------------------------------------------
// Evidence builders
// ---------------------------------------------------------------------------

function wikidataEvidenceRecord(evidenceId: string, linkedType: 'cause' | 'driver', linkedId: string, title: string, qid: string, claimText: string, retrievedAt: string, role: 'SUPPORTS_CAUSE' | 'SUPPORTS_DRIVER'): SourceEvidenceRecord {
  return {
    evidence_id: evidenceId,
    linked_record_type: linkedType,
    linked_record_id: linkedId,
    source_type: 'WIKIDATA',
    source_title: title,
    source_url: `https://www.wikidata.org/wiki/${qid}`,
    source_id: qid,
    evidence_role: role,
    evidence_text: claimText.slice(0, 300),
    retrieved_at: retrievedAt,
    verification_status: 'PROBABLE',
    confidence: 0.8,
  };
}

function wikipediaEvidenceRecord(evidenceId: string, linkedType: 'cause' | 'driver', linkedId: string, pageTitle: string, pageUrl: string, snippetText: string, retrievedAt: string, role: 'SUPPORTS_CAUSE' | 'SUPPORTS_DRIVER'): SourceEvidenceRecord {
  return {
    evidence_id: evidenceId,
    linked_record_type: linkedType,
    linked_record_id: linkedId,
    source_type: 'WIKIPEDIA',
    source_title: pageTitle,
    source_url: pageUrl,
    source_id: null,
    evidence_role: role,
    evidence_text: snippetText.slice(0, 300),
    retrieved_at: retrievedAt,
    verification_status: 'PROBABLE',
    confidence: 0.7,
  };
}

function unknownCauseRow(changeId: string, researchStatus: ResearchStatus, notes: string): ChangeCauseRecord {
  return {
    change_cause_id: `cause:${changeId}`,
    change_id: changeId,
    event_id: null,
    cause_type: 'UNKNOWN_AFTER_RESEARCH',
    mechanism: 'UNKNOWN',
    causal_status: 'UNKNOWN',
    confidence: 0,
    research_status: researchStatus,
    notes_short: notes.slice(0, 240),
  };
}

function unknownDriverRow(changeCauseId: string): DriverRecord {
  return {
    driver_id: `driver:${changeCauseId.slice('cause:'.length)}`,
    change_cause_id: changeCauseId,
    driver_type: 'UNKNOWN',
    driver_summary: null,
    driver_status: 'UNKNOWN',
    confidence: 0,
    source_evidence_ids: [],
  };
}

// ---------------------------------------------------------------------------
// Per-change research (WO §5/§6)
// ---------------------------------------------------------------------------

interface PocRow { change_id: string; entity_id: string; change_type: string; era: string; region: string; ref_year: number }

interface AcceptedCandidate {
  cause: ChangeCauseRecord;
  driver: DriverRecord;
  evidence: SourceEvidenceRecord[];
  event: EventRecord;
  geographyChecked: boolean;
  entityMentioned: boolean;
}


function mentionOf(extract: string, names: string[]): string | null {
  for (const name of names) {
    if (extract.toLowerCase().includes(name.toLowerCase())) return name;
  }
  return null;
}

async function cachedEntityClaims(qid: string): Promise<{ entity: WdEntity | null; claims: Record<string, WdStatement[]> } | null> {
  const c1Path = join(ROOT, WD_C1_CACHE, `${qid}.json`);
  if (existsSync(c1Path)) {
    const entry = readJson<{ entity: WdEntity | null }>(c1Path);
    if (entry.entity !== null) return { entity: entry.entity, claims: entry.entity.claims ?? {} };
  }
  const fetched = await eventEntity(qid);
  if (fetched === null) return null;
  return { entity: fetched, claims: fetched.claims ?? {} };
}

function p576YearOf(claims: Record<string, WdStatement[]> | undefined): number | null {
  const time = claimTimeValue(claims, 'P576');
  return time === null ? null : wdYearOfTime(time);
}

function successionQids(claims: Record<string, WdStatement[]> | undefined): { predecessors: string[]; successors: string[] } {
  return {
    predecessors: claimQids(claims, 'P1365').slice(0, 2),
    successors: claimQids(claims, 'P1366').slice(0, 2),
  };
}

function claimDetailText(eventQid: string, property: string, entityQid: string, year: number | null): string {
  const propLabels: Record<string, string> = {
    P710: 'participant',
    P607: 'conflict',
    P576: 'dissolved, abolished or demolished',
    P1365: 'replaces',
    P1366: 'replaced by',
  };
  return `wd:${eventQid} ${property} (${propLabels[property] ?? property}) -> ${entityQid}` +
    (year !== null ? ` (year ${year})` : '');
}

function candidateNote(eventLabel: string, eventYear: number | null, keyword: string, snippetText: string): string {
  return `"${eventLabel}" (${eventYear}) outcome keyword "${keyword}": ${snippetText}`.slice(0, 240);
}


function obsYearOf(obsById: Map<string, ObservationRecord>, observationId: string | null): number | null {
  if (observationId === null) return null;
  const obs = obsById.get(observationId);
  return obs === undefined ? null : obs.valid_from;
}

function mergedCandidates(hits: SparqlHit[]): SparqlHit[] {
  const byQid = new Map<string, SparqlHit>();
  for (const hit of hits) {
    const existing = byQid.get(hit.eventQid);
    if (existing === undefined) {
      byQid.set(hit.eventQid, { ...hit });
      continue;
    }
    if (existing.year === null && hit.year !== null) existing.year = hit.year;
    if (existing.eventLabel === null && hit.eventLabel !== null) existing.eventLabel = hit.eventLabel;
  }
  return [...byQid.values()];
}

// ---------------------------------------------------------------------------
// Per-change research (WO §5/§6)
// ---------------------------------------------------------------------------


interface ChangeResearch {
  causes: ChangeCauseRecord[];
  drivers: DriverRecord[];
  newEvidence: SourceEvidenceRecord[];
  events: EventRecord[];
  researched: boolean;
  geographyChecked: boolean;
  timeDistinguished: boolean;
  multipleSources: number;
}

function timeWindowFor(change: ChangeRecord, fromYear: number | null, toYear: number | null): [number, number] | null {
  if (change.change_type === 'APPEARANCE' && toYear !== null) return [toYear - 15, toYear + 5];
  if (change.change_type === 'OBSERVATION_END' && fromYear !== null) return [fromYear - 15, fromYear + 5];
  if (fromYear !== null && toYear !== null) return [fromYear - 15, toYear + 5];
  return null;
}

function entityNamesOf(entity: EntityRecord, cachedEntity: WdEntity | null): string[] {
  const names = new Set<string>();
  if (typeof entity.name === 'string' && entity.name.length >= 3) names.add(entity.name);
  const wikidataLabel = cachedEntity?.labels?.en?.value;
  if (typeof wikidataLabel === 'string' && wikidataLabel.length >= 3) names.add(wikidataLabel);
  return [...names];
}

function nowIso(): string {
  return new Date().toISOString();
}


// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Accepted-cause assembly
// ---------------------------------------------------------------------------

interface CandidateForBuild {
  change_id: string;
  eventQid: string;
  eventLabel: string;
  year: number;
  enwikiTitle: string;
  summary: { extract: string; url: string };
  outcome: { keyword: string; snippet: string };
  entityQid: string;
  retrievedAt: string;
  geographyChecked: boolean;
  classification: { causeType: CauseType; mechanism: Mechanism; eventType: string };
  entityMentioned: boolean;
}

function buildAcceptedCause(candidate: CandidateForBuild, index: number): AcceptedCandidate {
  const changeId = candidate.change_id;
  const suffix = index === 0 ? '' : `:${index + 1}`;
  const changeCauseId = `cause:${changeId}${suffix}`;
  const driverId = `driver:${changeCauseId.slice('cause:'.length)}`;
  const driver = extractDriver(candidate.summary.extract);
  const driverEvidence = driver === null ? null : wikipediaEvidenceRecord(
    `evidence:${driverId}:1`, 'driver', driverId, candidate.eventLabel, candidate.summary.url,
    driver.summary, candidate.retrievedAt, 'SUPPORTS_DRIVER',
  );
  const cause: ChangeCauseRecord = {
    change_cause_id: changeCauseId,
    change_id: changeId,
    event_id: `event:wikidata:${candidate.eventQid}`,
    cause_type: candidate.classification.causeType,
    mechanism: candidate.classification.mechanism,
    causal_status: 'PROBABLE',
    confidence: 0.6,
    research_status: 'SEARCHED_MULTIPLE_SOURCES',
    notes_short: candidateNote(candidate.eventLabel, candidate.year, candidate.classification.causeType, candidate.summary.extract),
  };
  const evidence: SourceEvidenceRecord[] = [
    wikidataEvidenceRecord(
      `evidence:${changeCauseId}:1`, 'cause', changeCauseId,
      candidate.eventLabel, candidate.eventQid,
      `SPARQL ?event (P710|P607) wd:${candidate.entityQid} -> wd:${candidate.eventQid} "${candidate.eventLabel}" (year ${candidate.year})`,
      candidate.retrievedAt, 'SUPPORTS_CAUSE',
    ),
    wikipediaEvidenceRecord(
      `evidence:${changeCauseId}:2`, 'cause', changeCauseId,
      candidate.eventLabel, candidate.summary.url, candidate.outcome.snippet, candidate.retrievedAt, 'SUPPORTS_CAUSE',
    ),
  ];
  if (driverEvidence !== null) evidence.push(driverEvidence);
  const driverRecord: DriverRecord = driver === null ? unknownDriverRow(changeCauseId) : {
    driver_id: driverId,
    change_cause_id: changeCauseId,
    driver_type: driver.type,
    driver_summary: driver.summary,
    driver_status: driver.status,
    confidence: driver.status === 'SUPPORTED' ? 0.6 : 0.5,
    source_evidence_ids: driverEvidence !== null ? [driverEvidence.evidence_id] : [],
  };
  const eventRecord: EventRecord = {
    event_id: `event:wikidata:${candidate.eventQid}`,
    event_name: candidate.eventLabel,
    event_type: candidate.classification.eventType,
    start_date: candidate.year,
    end_date: null,
    date_precision: 'YEAR',
    description_short: candidate.outcome.snippet.slice(0, 200),
    wikidata_id: candidate.eventQid,
    wikipedia_title: candidate.enwikiTitle,
    source_status: 'PROBABLE',
    confidence: 0.7,
  };
  return { cause, driver: driverRecord, evidence, event: eventRecord, geographyChecked: candidate.geographyChecked, entityMentioned: candidate.entityMentioned };
}

async function researchChange(pocRow: PocRow, change: ChangeRecord, entity: EntityRecord, obsById: Map<string, ObservationRecord>): Promise<ChangeResearch> {
  const out: ChangeResearch = {
    causes: [], drivers: [], newEvidence: [], events: [],
    researched: false, geographyChecked: false, timeDistinguished: false, multipleSources: 0,
  };
  const qid = entity.wikidata_id;
  if (qid === null) {
    const cause = unknownCauseRow(change.change_id, 'REQUIRES_MANUAL_REVIEW', 'Entity has no Wikidata QID; SPARQL research impossible without a match; manual review required.');
    out.causes.push(cause);
    out.drivers.push(unknownDriverRow(cause.change_cause_id));
    return out;
  }
  out.researched = true;
  const cached = await cachedEntityClaims(qid);
  const claims = cached?.claims ?? {};
  const entityNames = entityNamesOf(entity, cached?.entity ?? null);
  const fromYear = obsYearOf(obsById, change.from_observation_id) ?? (change.change_type === 'OBSERVATION_END' ? pocRow.ref_year : null);
  const toYear = obsYearOf(obsById, change.to_observation_id) ?? (change.change_type === 'APPEARANCE' ? pocRow.ref_year : null);
  const window = timeWindowFor(change, fromYear, toYear);
  out.timeDistinguished = window !== null;
  const retrievedAt = nowIso();

  const allHits = await sparqlCandidates(qid);
  const dated = mergedCandidates(allHits).filter((hit) => hit.year !== null);
  const timeFiltered = window === null
    ? []
    : dated.filter((hit) => hit.year !== null && hit.year >= window[0] && hit.year <= window[1]);

  const accepted: CandidateForBuild[] = [];
  let fetches = 0;
  for (const hit of timeFiltered) {
    if (accepted.length >= MAX_CAUSES_PER_CHANGE || fetches >= MAX_CANDIDATE_FETCHES) break;
    fetches += 1;
    const event = await eventEntity(hit.eventQid);
    if (event === null) continue;
    const enwikiTitle = event.sitelinks?.enwiki?.title ?? null;
    if (enwikiTitle === null) continue;
    const summary = await wikipediaSummary(enwikiTitle, hit.eventQid);
    if (summary === null) continue;
    const outcome = outcomeSnippet(summary.extract);
    if (outcome === null) continue;
    const eventLabel = event.labels?.en?.value ?? hit.eventLabel ?? hit.eventQid;
    const p31Labels: string[] = [];
    for (const p31Qid of claimQids(event.claims ?? {}, 'P31')) {
      requestLabel(p31Qid);
      p31Labels.push(p31Qid);
    }
    for (const p276Qid of claimQids(event.claims ?? {}, 'P276')) requestLabel(p276Qid);
    await flushLabels();
    const classification = classifyEvent(`${eventLabel} ${p31Labels.map((p31Qid) => labelOf(p31Qid) ?? '').join(' ')}`, summary.extract);
    const geoLabel = claimQids(event.claims ?? {}, 'P276')
      .map((p276Qid) => labelOf(p276Qid))
      .find((label): label is string => label !== null) ?? null;
    const mention = mentionOf(summary.extract, entityNames);
    accepted.push({
      change_id: change.change_id,
      entityQid: qid,
      eventQid: hit.eventQid,
      eventLabel,
      year: hit.year ?? 0,
      enwikiTitle,
      summary,
      outcome,
      retrievedAt,
      entityMentioned: mention !== null,
      geographyChecked: geoLabel !== null,
      classification,
    });
  }
  out.geographyChecked = accepted.some((a) => a.geographyChecked);

  const p576Year = p576YearOf(claims);
  const succession = successionQids(claims);

  if (change.change_type === 'APPEARANCE' && (succession.predecessors.length > 0 || succession.successors.length > 0)) {
    // WO §14: APPEARANCE is a dataset boundary. Overlapping events are temporal-only
    // unless their extract mentions the entity; succession chains require the
    // predecessor/successor extract itself to support the claim (then SECESSION-family).
    const extractSupported = accepted.filter((a) => a.entityMentioned);
    if (extractSupported.length > 0) {
      for (const [index, candidate] of extractSupported.entries()) {
        const built = buildAcceptedCause(candidate, index);
        out.causes.push(built.cause);
        out.drivers.push(built.driver);
        out.newEvidence.push(...built.evidence);
        out.events.push(built.event);
      }
      out.multipleSources = extractSupported.length;
      return out;
    }
    for (const relativeQid of [...succession.predecessors, ...succession.successors]) {
      const relative = await eventEntity(relativeQid);
      const relativeTitle = relative?.sitelinks?.enwiki?.title ?? null;
      if (relativeTitle === null || relative === null) continue;
      const summary = await wikipediaSummary(relativeTitle, relativeQid);
      if (summary === null) continue;
      const outcome = outcomeSnippet(summary.extract);
      if (outcome === null) continue;
      if (mentionOf(summary.extract, entityNames) === null) continue;
      const cause: ChangeCauseRecord = {
        change_cause_id: `cause:${change.change_id}`,
        change_id: change.change_id,
        event_id: null,
        cause_type: 'SECESSION',
        mechanism: 'INDEPENDENCE',
        causal_status: 'PROBABLE',
        confidence: 0.6,
        research_status: 'SEARCHED_MULTIPLE_SOURCES',
        notes_short: `Succession chain (P1365/P1366) supported by extract of ${relativeTitle}: ${outcome.snippet}`.slice(0, 240),
      };
      out.causes.push(cause);
      out.drivers.push(unknownDriverRow(cause.change_cause_id));
      out.newEvidence.push(
        wikidataEvidenceRecord(
          `evidence:${cause.change_cause_id}:1`, 'cause', cause.change_cause_id,
          entity.name, qid,
          claimDetailText(qid, succession.predecessors.includes(relativeQid) ? 'P1365' : 'P1366', relativeQid, p576Year),
          retrievedAt, 'SUPPORTS_CAUSE',
        ),
        wikipediaEvidenceRecord(
          `evidence:${cause.change_cause_id}:2`, 'cause', cause.change_cause_id,
          relativeTitle, summary.url, outcome.snippet, retrievedAt, 'SUPPORTS_CAUSE',
        ),
      );
      out.multipleSources += 1;
      return out;
    }
    const cause = unknownCauseRow(
      change.change_id, 'REQUIRES_MANUAL_REVIEW',
      `APPEARANCE with P1365/P1366 succession chain (predecessors: ${succession.predecessors.join(',') || 'none'}, successors: ${succession.successors.join(',') || 'none'}); no successor/predecessor extract support found; temporal-only events rejected. Manual review required.`,
    );
    out.causes.push(cause);
    out.drivers.push(unknownDriverRow(cause.change_cause_id));
    return out;
  }

  if (accepted.length > 0) {
    for (const [index, candidate] of accepted.entries()) {
      const built = buildAcceptedCause(candidate, index);
      out.causes.push(built.cause);
      out.drivers.push(built.driver);
      out.newEvidence.push(...built.evidence);
      out.events.push(built.event);
    }
    out.multipleSources = accepted.length;
    return out;
  }

  if (change.change_type === 'OBSERVATION_END' && p576Year !== null && fromYear !== null && p576Year === fromYear) {
    const cause: ChangeCauseRecord = {
      change_cause_id: `cause:${change.change_id}`,
      change_id: change.change_id,
      event_id: null,
      cause_type: 'DISSOLUTION',
      mechanism: 'STATE_DISSOLUTION',
      causal_status: 'PROBABLE',
      confidence: 0.6,
      research_status: 'SEARCHED_SOURCE_FOUND',
      notes_short: `P576 (dissolved) year ${p576Year} equals ending observation year ${fromYear}.`,
    };
    out.causes.push(cause);
    out.drivers.push(unknownDriverRow(cause.change_cause_id));
    out.newEvidence.push(wikidataEvidenceRecord(
      `evidence:${cause.change_cause_id}:1`, 'cause', cause.change_cause_id,
      entity.name, qid, claimDetailText(qid, 'P576', qid, p576Year), retrievedAt, 'SUPPORTS_CAUSE',
    ));
    return out;
  }

  const cause = unknownCauseRow(
    change.change_id, 'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
    `SPARQL P710/P607 events within window [${window === null ? 'n/a' : `${window[0]}, ${window[1]}`}]: ${dated.length} dated candidates total, ${timeFiltered.length} time-matched; none passed the territorial-outcome extract check.`,
  );
  out.causes.push(cause);
  out.drivers.push(unknownDriverRow(cause.change_cause_id));
  return out;
}

// ---------------------------------------------------------------------------
// Main — orchestration, audit, coverage, artifact writing
// ---------------------------------------------------------------------------

function buildAuditRow(pocRow: PocRow, change: ChangeRecord | undefined, research: ChangeResearch, evidenceAll: SourceEvidenceRecord[], obsById: Map<string, ObservationRecord>): AuditRow {
  const observationPresent = change !== undefined
    && (change.from_observation_id === null || obsById.has(change.from_observation_id))
    && (change.to_observation_id === null || obsById.has(change.to_observation_id));
  const probableCauses = research.causes.filter((c) => c.causal_status === 'PROBABLE');
  const causeClaimHasEvidence = probableCauses.every((cause) => evidenceAll.some(
    (e) => e.linked_record_id === cause.change_cause_id && e.evidence_role === 'SUPPORTS_CAUSE',
  ));
  const activeDrivers = research.drivers.filter((d) => d.driver_status === 'SUPPORTED' || d.driver_status === 'PROBABLE');
  const driverClaimHasEvidence = activeDrivers.every((driver) => evidenceAll.some(
    (e) => e.linked_record_id === driver.driver_id && e.evidence_role === 'SUPPORTS_DRIVER',
  ));
  const causePresentOrUnknown = research.causes.length > 0
    && research.causes.every((c) => c.cause_type !== 'UNKNOWN');
  const driverChecked = research.drivers.length === research.causes.length && research.causes.length > 0;
  const pass = observationPresent && causeClaimHasEvidence && driverClaimHasEvidence
    && causePresentOrUnknown && driverChecked && research.researched;
  return {
    change_id: pocRow.change_id,
    observation_present: observationPresent,
    change_present: change !== undefined,
    cause_researched: research.researched,
    cause_present_or_unknown_after_research: causePresentOrUnknown,
    driver_checked: driverChecked,
    driver_present: research.drivers.some((d) => d.driver_status !== 'UNKNOWN'),
    narrative_present: false,
    cause_claim_has_evidence: causeClaimHasEvidence,
    driver_claim_has_evidence: driverClaimHasEvidence,
    map_event_time_distinguished: research.timeDistinguished,
    map_event_geography_checked: research.geographyChecked,
    pass_fail: pass ? 'PASS' : 'FAIL',
  };
}

interface CoverageBreakdown { [key: string]: { changes: number; changesWithCause: number } }

function coverageBucket(breakdown: CoverageBreakdown, key: string, withCause: boolean): void {
  const bucket = breakdown[key] ?? { changes: 0, changesWithCause: 0 };
  bucket.changes += 1;
  if (withCause) bucket.changesWithCause += 1;
  breakdown[key] = bucket;
}

async function main(): Promise<void> {
  const changesAll = loadTable<ChangeRecord>('changes.json');
  const obsAll = loadTable<ObservationRecord>('observations.json');
  const obsById = new Map<string, ObservationRecord>(obsAll.map((o) => [o.observation_id, o]));
  const changeById = new Map<string, ChangeRecord>(changesAll.map((c) => [c.change_id, c]));

  const causes: ChangeCauseRecord[] = [];
  const drivers: DriverRecord[] = [];
  const evidenceAll: SourceEvidenceRecord[] = [...existingEvidence];
  const evidenceKeys = new Set<string>(existingEvidence.map(
    (e) => `${e.linked_record_id}|${e.evidence_role}|${e.source_type}|${e.evidence_text}`,
  ));
  const events: EventRecord[] = [];
  const eventIds = new Set<string>();
  const auditRows: AuditRow[] = [];
  const byEra: CoverageBreakdown = {};
  const byRegion: CoverageBreakdown = {};
  const byChangeType: CoverageBreakdown = {};

  let processed = 0;
  for (const pocRow of target) {
    const change = changeById.get(pocRow.change_id);
    const entity = change === undefined ? undefined : entitiesByEntityId.get(pocRow.entity_id);
    if (change === undefined || entity === undefined) {
      auditRows.push({
        change_id: pocRow.change_id,
        observation_present: false, change_present: false, cause_researched: false,
        cause_present_or_unknown_after_research: false, driver_checked: false, driver_present: false,
        narrative_present: false, cause_claim_has_evidence: false, driver_claim_has_evidence: true,
        map_event_time_distinguished: false, map_event_geography_checked: false, pass_fail: 'FAIL',
      });
      continue;
    }
    const research = await researchChange(pocRow, change, entity, obsById);
    causes.push(...research.causes);
    drivers.push(...research.drivers);
    for (const event of research.events) {
      if (eventIds.has(event.event_id)) continue;
      eventIds.add(event.event_id);
      events.push(event);
    }
    for (const record of research.newEvidence) {
      const contentKey = `${record.linked_record_id}|${record.evidence_role}|${record.source_type}|${record.evidence_text}`;
      if (evidenceKeys.has(contentKey)) continue;
      evidenceKeys.add(contentKey);
      evidenceAll.push(record);
    }
    auditRows.push(buildAuditRow(pocRow, change, research, evidenceAll, obsById));
    const hasCause = research.causes.some((c) => c.causal_status === 'PROBABLE');
    coverageBucket(byEra, pocRow.era, hasCause);
    coverageBucket(byRegion, pocRow.region, hasCause);
    coverageBucket(byChangeType, pocRow.change_type, hasCause);
    processed += 1;
    if (processed % 25 === 0) {
      console.log(`processed ${processed}/${target.length} changes; ${networkCalls} network calls; ${causes.length} cause rows`);
    }
  }

  const causeStatus: Record<string, number> = {};
  for (const cause of causes) causeStatus[cause.causal_status] = (causeStatus[cause.causal_status] ?? 0) + 1;
  const researchStatus: Record<string, number> = {};
  for (const cause of causes) researchStatus[cause.research_status] = (researchStatus[cause.research_status] ?? 0) + 1;
  const driverStatus: Record<string, number> = {};
  for (const driver of drivers) driverStatus[driver.driver_status] = (driverStatus[driver.driver_status] ?? 0) + 1;
  const causeTypeCounts: Record<string, number> = {};
  for (const cause of causes) causeTypeCounts[cause.cause_type] = (causeTypeCounts[cause.cause_type] ?? 0) + 1;

  const newEvidence = evidenceAll.slice(existingEvidence.length);
  const sourceCounts = {
    wikipedia: newEvidence.filter((e) => e.source_type === 'WIKIPEDIA').length,
    wikidata: newEvidence.filter((e) => e.source_type === 'WIKIDATA').length,
    other: newEvidence.filter((e) => e.source_type !== 'WIKIPEDIA' && e.source_type !== 'WIKIDATA').length,
    multiple_source_verified: causes.filter((cause) => {
      const roles = evidenceAll.filter((e) => e.linked_record_id === cause.change_cause_id && e.evidence_role === 'SUPPORTS_CAUSE');
      return roles.some((e) => e.source_type === 'WIKIDATA') && roles.some((e) => e.source_type === 'WIKIPEDIA');
    }).length,
  };

  const coverage = {
    generatedAt: new Date().toISOString(),
    counts: {
      observations: obsAll.length,
      changes: target.length,
      causes: causes.length,
      drivers: drivers.length,
      events: events.length,
      narratives: 0,
    },
    causeStatus,
    researchStatus,
    driverStatus,
    causeTypes: causeTypeCounts,
    sources: sourceCounts,
    byEra,
    byRegion,
    byChangeType,
  };

  writeTable('change-causes.json', causes);
  writeTable('drivers.json', drivers);
  writeTable('source-evidence.json', evidenceAll);
  writeTable('events-enriched.json', events);
  writeFileSync(join(ROOT, OUT_DIR, 'n1-audit.json'), JSON.stringify(auditRows, null, 2));
  writeFileSync(join(ROOT, OUT_DIR, 'n1-coverage.json'), JSON.stringify(coverage, null, 2));

  console.log('--- WO-N1 research complete ---');
  console.log(JSON.stringify(coverage, null, 2));
  const failed = auditRows.filter((a) => a.pass_fail === 'FAIL');
  console.log(`audit: ${auditRows.length} rows, ${auditRows.length - failed.length} PASS, ${failed.length} FAIL`);
  if (failed.length > 0) {
    for (const row of failed.slice(0, 20)) console.log(`FAIL ${row.change_id}`);
  }
}

main().catch((error: unknown) => {
  console.error('WO-N1 research failed:', error);
  process.exitCode = 1;
});
