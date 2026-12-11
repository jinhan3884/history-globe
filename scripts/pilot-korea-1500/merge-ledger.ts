/**
 * WO Korea-1500 — step D: merge the research slices into one ledger.
 *
 * Inputs (research trail, never edited by this script):
 *   data/research/pilot-korea-1500/research/raw/*.json   research slices
 *   data/research/pilot-korea-1500/fixtures/fixed-sample.json  comparison samples
 *   data/research/pilot-korea-1500/curation.json         curation overrides
 *   data/research/pilot-korea-1500/sources/index.json    pinned snapshots
 *   data/research/pilot-korea-1500/narratives.json       authored narratives
 *   data/research/pilot-korea-1500/scope.json            resolved polygon
 * Outputs:
 *   data/research/pilot-korea-1500/ledger.json  full ledger + merge report
 *   data/research/pilot-korea-1500/payload.json panel payload (published rows)
 *
 * Clustering is deterministic: records merge when their kind, interval and
 * normalised label agree, or when curation names an explicit shared key
 * (cross-language duplicates such as 임진왜란 / "Imjin War").
 *
 * Usage: npx tsx scripts/pilot-korea-1500/merge-ledger.ts
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  DiscoveryPath,
  EventRecord,
  HoldRecord,
  KoreaPilotLedger,
  KoreaPilotPayload,
  NarrativeDoc,
  RegionScope,
  ReviewStatus,
  SearchLogEntry,
  SourceEntry,
  SpatialRelation,
} from '../../src/history/ledger';
import { CENTURY_1500_1599, YEAR_1500, queryWindow } from '../../src/history/window';
import type { RecordKind, TemporalPrecision } from '../../src/history/window';

const BASE = 'data/research/pilot-korea-1500';
const RAW_DIR = join(BASE, 'research/raw');
const FIXTURES_PATH = join(BASE, 'fixtures/fixed-sample.json');
const CURATION_PATH = join(BASE, 'curation.json');
const INDEX_PATH = join(BASE, 'sources/index.json');
const NARRATIVES_PATH = join(BASE, 'narratives.json');
const SCOPE_PATH = join(BASE, 'scope.json');
const OUT_LEDGER = join(BASE, 'ledger.json');
const OUT_PAYLOAD = join(BASE, 'payload.json');

/** Research slice as the agents wrote it. */
interface RawEvent {
  event_id: string;
  label: string;
  label_en?: string | null;
  type: string;
  agent: string;
  source_period_text: string;
  start_year: number | null;
  end_year: number | null;
  precision: TemporalPrecision;
  end_precision?: TemporalPrecision | null;
  place_name?: string | null;
  spatial_relation?: SpatialRelation;
  kind: RecordKind;
  evidence_ids: string[];
  discovery_path?: string;
  review_status?: ReviewStatus;
  notes?: string;
}

interface TaggedEvent {
  event: RawEvent;
  producer: string;
}

interface RawSource {
  source_id: string;
  url: string;
  doc_title: string;
  publisher?: string;
  locator?: string;
  retrieved_at?: string;
  revision_id?: number | null;
  supports?: string[];
  excerpt?: string;
}

interface RawFragment {
  producer: string;
  producedAt?: string;
  sources: RawSource[];
  events: RawEvent[];
  search_log?: {
    query: string;
    target_window?: string;
    path?: string;
    result_urls?: string[];
    decision?: string;
    reason?: string;
  }[];
  holds?: { candidate_label: string; why_held: string; evidence_ids?: string[] }[];
}

interface PinnedIndexEntry {
  source_id: string;
  kind: string;
  url: string;
  docTitle: string;
  lang: string | null;
  pinnedPath: string;
  revisionId: number | null;
  fetchedAt: string;
  textChars: number;
  textSha256: string;
  notes: string;
}

interface PinnedIndex {
  sources: PinnedIndexEntry[];
}

interface EvidenceDrop {
  recordId: string;
  sourceId: string;
  reason: string;
}

interface Curation {
  dedupeKeys: Record<string, string>;
  /** Merge key → record id that wins when sources disagree. */
  canonicalRecords: Record<string, string>;
  publishedRecords: string[];
  unpublishedRecords: string[];
  unpublishReasons?: Record<string, string>;
  evidenceDrops?: EvidenceDrop[];
  extraSources: SourceEntry[];
  labelOverrides: Record<string, { label?: string; labelEn?: string }>;
}

interface ScopeFile {
  probe: { label: string; point: [number, number] };
  slice: { year: number; file: string; sliceSha256: string };
  clickedFeatureName: string;
  hits: {
    featureIndex: number;
    name: string | null;
    bounds: { minLon: number; minLat: number; maxLon: number; maxLat: number } | null;
    geometrySha256: string;
  }[];
  resolution: {
    entityId: string | null;
    matchedPolityName: string | null;
    wikidataId: string | null;
    knowledge: { label: string; description: string | null } | null;
  };
}

/**
 * Which discovery bucket a rule producer belongs to. The slices were run with
 * region+time+topic prompts only; the fixture author was handed the work
 * order's comparison table, so its rows are never counted as discovery.
 */
const DISCOVERY_BY_PRODUCER: Record<string, DiscoveryPath> = {
  RWikiBaseline: 'WIKI_BASELINE',
  RWikiRevisions: 'WIKI_BASELINE',
  RSearch1500: 'INDEPENDENT_SEARCH',
  RSearchCentury: 'INDEPENDENT_SEARCH',
  'fixed-sample': 'FIXED_SAMPLE_REGRESSION',
};

const DISCOVERY_PRIORITY: DiscoveryPath[] = [
  'FIXED_SAMPLE_REGRESSION',
  'INDEPENDENT_SEARCH',
  'ENRICHMENT',
  'WIKI_BASELINE',
];

function readJson<T>(path: string): T | null {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/**
 * Only files with a producer, a source list and an event list take part in
 * the merge — the directory also holds annex files (revision pins, indices).
 */
function isFragment(value: unknown): value is RawFragment {
  if (typeof value !== 'object' || value === null) return false;
  if (!('producer' in value) || typeof value.producer !== 'string') return false;
  if (!('sources' in value) || !Array.isArray(value.sources)) return false;
  if (!('events' in value) || !Array.isArray(value.events)) return false;
  return true;
}

/**
 * Keeps Hangul/digits, drops case, punctuation and bracketed glosses: the
 * merge key's label part. Research rows carry the same event once with a
 * Korean label and once with an English gloss in brackets, so the gloss must
 * not split the cluster.
 */
function labelKey(label: string): string {
  return label
    .normalize('NFC')
    .replace(/[（(\[][^)）\]]*[)）\]]/g, '')
    .toLowerCase()
    .replace(/[\s()[\]{}·,"'`~!@#$%^&*_+=|\\/<>;:?.\u3000-]/g, '');
}

function clusterKeyOf(event: RawEvent): string {
  return [
    event.kind,
    event.start_year ?? 'null',
    event.end_year ?? 'null',
    labelKey(event.label),
  ].join('|');
}

/**
 * Identity form of a source URL: scheme-insensitive (a reference work is the
 * same document over http and https), fragment-free and trailing-slash-free.
 */
function normalizeUrl(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/#.*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function discoveryOf(producer: string): DiscoveryPath {
  return DISCOVERY_BY_PRODUCER[producer] ?? 'INDEPENDENT_SEARCH';
}

/**
 * Publish rule (§6): a record reaches the panel only when it is adopted,
 * carries at least one piece of evidence, and the real window filter places
 * it inside one of the two windows. Curation may force-include a record or
 * hold one back, and every override is visible in the ledger.
 */
function isPublishable(record: EventRecord, curation: Curation): boolean {
  if (curation.publishedRecords.includes(record.recordId)) return true;
  if (curation.unpublishedRecords.includes(record.recordId)) return false;
  if (record.reviewStatus !== 'ADOPTED') return false;
  if (record.evidenceIds.length === 0) return false;
  return (
    queryWindow([record], YEAR_1500).matches.length > 0 ||
    queryWindow([record], CENTURY_1500_1599).matches.length > 0
  );
}

function mergeRecords(
  key: string,
  cluster: TaggedEvent[],
  curation: Curation,
): EventRecord {
  const authority = curation.canonicalRecords[key];
  const ranked = [...cluster].sort((a, b) => {
    if (authority !== undefined) {
      if (a.event.event_id === authority) return -1;
      if (b.event.event_id === authority) return 1;
    }
    const byEvidence = b.event.evidence_ids.length - a.event.evidence_ids.length;
    if (byEvidence !== 0) return byEvidence;
    return a.event.event_id.localeCompare(b.event.event_id);
  });
  const canonical = ranked[0];
  if (canonical === undefined) throw new Error('empty cluster');

  const evidenceIds: string[] = [];
  const discoveryAll: DiscoveryPath[] = [];
  for (const member of ranked) {
    for (const id of member.event.evidence_ids) {
      if (!evidenceIds.includes(id)) evidenceIds.push(id);
    }
    const discovery = discoveryOf(member.producer);
    if (!discoveryAll.includes(discovery)) discoveryAll.push(discovery);
  }
  const discovery =
    DISCOVERY_PRIORITY.find((candidate) => discoveryAll.includes(candidate)) ??
    'INDEPENDENT_SEARCH';

  const labelEn = ranked
    .map((member) => member.event.label_en ?? null)
    .find((value) => value !== null);
  const override = curation.labelOverrides[canonical.event.event_id];
  const reviewStatus: ReviewStatus = ranked.some(
    (member) => member.event.review_status === 'ADOPTED',
  )
    ? 'ADOPTED'
    : (canonical.event.review_status ?? 'HELD');

  const event = canonical.event;
  return {
    recordId: event.event_id,
    caseId: event.event_id,
    label: override?.label ?? event.label,
    labelEn: override?.labelEn ?? labelEn ?? null,
    type: event.type,
    agent: event.agent,
    kind: event.kind,
    startYear: event.start_year,
    endYear: event.end_year,
    precision: event.precision,
    endPrecision: event.end_precision ?? null,
    sourcePeriodText: event.source_period_text,
    placeName: event.place_name ?? null,
    spatialRelation: event.spatial_relation ?? 'POLITY_LEVEL',
    evidenceIds,
    discovery,
    discoveryAll,
    producer: canonical.producer,
    reviewStatus,
    published: false,
    mergedFrom: ranked.slice(1).map((member) => member.event.event_id),
    clusterKey: clusterKeyOf(event),
    notes: event.notes ?? '',
  };
}

function collectSources(
  fragments: RawFragment[],
  index: PinnedIndex | null,
  curation: Curation,
): Map<string, SourceEntry> {
  const sources = new Map<string, SourceEntry>();
  const pinnedByUrl = new Map<string, PinnedIndexEntry>();
  for (const pinned of index?.sources ?? []) pinnedByUrl.set(normalizeUrl(pinned.url), pinned);

  for (const fragment of fragments) {
    for (const raw of fragment.sources) {
      const pinned = pinnedByUrl.get(normalizeUrl(raw.url));
      const existing = sources.get(raw.source_id);
      sources.set(raw.source_id, {
        sourceId: raw.source_id,
        url: raw.url,
        docTitle: raw.doc_title,
        publisher: raw.publisher ?? '',
        lang: null,
        revisionId: raw.revision_id ?? pinned?.revisionId ?? null,
        retrievedAt: raw.retrieved_at ?? pinned?.fetchedAt ?? '',
        pinnedPath: pinned?.pinnedPath ?? null,
        notes:
          existing === undefined
            ? `cited by ${fragment.producer}`
            : `${existing.notes}, ${fragment.producer}`,
      });
    }
  }
  for (const pinned of index?.sources ?? []) {
    const existing = sources.get(pinned.source_id);
    if (existing === undefined) continue;
    sources.set(pinned.source_id, {
      ...existing,
      revisionId: existing.revisionId ?? pinned.revisionId,
      pinnedPath: pinned.pinnedPath,
      retrievedAt: existing.retrievedAt === '' ? pinned.fetchedAt : existing.retrievedAt,
      lang: pinned.lang,
      notes: `${existing.notes}; pinned snapshot ${pinned.textChars} chars`,
    });
  }
  for (const extra of curation.extraSources) sources.set(extra.sourceId, extra);
  return sources;
}

function publishedSourceIds(records: EventRecord[], narratives: NarrativeDoc[]): Set<string> {
  const ids = new Set<string>();
  for (const record of records) {
    if (!record.published) continue;
    for (const id of record.evidenceIds) ids.add(id);
  }
  for (const narrative of narratives) {
    for (const sentence of narrative.sentences) {
      for (const id of sentence.evidenceIds) ids.add(id);
    }
  }
  return ids;
}

function buildRegion(scopeFile: ScopeFile | null): RegionScope {
  const namedHit = scopeFile?.hits.find((hit) => hit.name !== null) ?? null;
  return {
    pilot: 'korea-1500',
    entityId: scopeFile?.resolution.entityId ?? '',
    clickedFeatureName: scopeFile?.clickedFeatureName ?? '',
    polityLabel: scopeFile?.resolution.matchedPolityName ?? '',
    wikidataId: scopeFile?.resolution.wikidataId ?? null,
    sourceBoundaryYear: scopeFile?.slice.year ?? 1500,
    geometrySha256: namedHit?.geometrySha256 ?? '',
    bounds: namedHit?.bounds ?? null,
    windows: [
      { label: '1500', from: 1500, toExclusive: 1501 },
      { label: '1500–1599', from: 1500, toExclusive: 1600 },
    ],
    notes: `research polygon = 1500 slice feature NAME "${scopeFile?.clickedFeatureName ?? ''}" containing ${scopeFile?.probe.label ?? ''} (${(scopeFile?.probe.point ?? []).join(', ')})`,
  };
}

function main(): void {
  const fragments: RawFragment[] = [];
  const skipped: string[] = [];
  for (const name of readdirSync(RAW_DIR).sort()) {
    if (!name.endsWith('.json')) continue;
    const raw = readJson<unknown>(join(RAW_DIR, name));
    if (isFragment(raw)) fragments.push(raw);
    else skipped.push(name);
  }
  const fixtures = readJson<unknown>(FIXTURES_PATH);
  if (isFragment(fixtures)) fragments.push(fixtures);
  if (skipped.length > 0) console.info(`skipped annex files: ${skipped.join(', ')}`);

  const curation = readJson<Curation>(CURATION_PATH) ?? {
    dedupeKeys: {},
    canonicalRecords: {},
    publishedRecords: [],
    unpublishedRecords: [],
    unpublishReasons: {},
    evidenceDrops: [],
    extraSources: [],
    labelOverrides: {},
  };
  const index = readJson<PinnedIndex>(INDEX_PATH);
  const scopeFile = readJson<ScopeFile>(SCOPE_PATH);
  const narratives = readJson<NarrativeDoc[]>(NARRATIVES_PATH) ?? [];
  const sources = collectSources(fragments, index, curation);

  const clusters = new Map<string, TaggedEvent[]>();
  for (const fragment of fragments) {
    for (const event of fragment.events) {
      const key = curation.dedupeKeys[event.event_id] ?? clusterKeyOf(event);
      const bucket = clusters.get(key);
      const tagged: TaggedEvent = { event, producer: fragment.producer };
      if (bucket === undefined) clusters.set(key, [tagged]);
      else bucket.push(tagged);
    }
  }

  const records: EventRecord[] = [];
  const mergeReport: string[] = [];
  for (const [key, cluster] of clusters) {
    const record = mergeRecords(key, cluster, curation);
    records.push(record);
    if (cluster.length > 1) {
      mergeReport.push(
        `merged ${cluster.length} rows into ${record.recordId} (key ${key}): ${cluster
          .map((member) => member.event.event_id)
          .join(', ')}`,
      );
      const intervals = new Set(
        cluster.map(
          (member) =>
            `${String(member.event.start_year)}${member.event.end_year === null ? '' : `–${member.event.end_year}`} (${member.event.precision})`,
        ),
      );
      if (intervals.size > 1) {
        mergeReport.push(
          `interval disagreement on ${record.recordId}: sources give ${[...intervals].join('; ')}; canonical interval kept, wording preserved in sourcePeriodText`,
        );
      }
    }
  }
  records.sort((a, b) => {
    const startA = a.startYear ?? Number.MAX_SAFE_INTEGER;
    const startB = b.startYear ?? Number.MAX_SAFE_INTEGER;
    if (startA !== startB) return startA - startB;
    return a.recordId.localeCompare(b.recordId);
  });
  // Curation may remove a citation whose quoted text is not in the cited
  // document; the row then has to stand on its remaining evidence.
  for (const drop of curation.evidenceDrops ?? []) {
    const record = records.find((candidate) => candidate.recordId === drop.recordId);
    if (record === undefined) continue;
    if (!record.evidenceIds.includes(drop.sourceId)) continue;
    record.evidenceIds = record.evidenceIds.filter((id) => id !== drop.sourceId);
    mergeReport.push(
      `evidence dropped from ${record.recordId}: ${drop.sourceId} — ${drop.reason}`,
    );
  }
  for (const record of records) {
    record.published = isPublishable(record, curation);
  }

  const holds: HoldRecord[] = [];
  const searchLog: SearchLogEntry[] = [];
  for (const fragment of fragments) {
    for (const hold of fragment.holds ?? []) {
      holds.push({
        holdId: `hold:${fragment.producer}:${labelKey(hold.candidate_label)}`,
        candidateLabel: hold.candidate_label,
        whyHeld: hold.why_held,
        evidenceIds: hold.evidence_ids ?? [],
        producer: fragment.producer,
      });
    }
    for (const entry of fragment.search_log ?? []) {
      searchLog.push({
        query: entry.query,
        targetWindow: entry.target_window ?? '',
        path: entry.path ?? '',
        resultUrls: entry.result_urls ?? [],
        decision: entry.decision ?? '',
        reason: entry.reason ?? '',
        producer: fragment.producer,
      });
    }
  }

  for (const [recordId, reason] of Object.entries(curation.unpublishReasons ?? {})) {
    const record = records.find((candidate) => candidate.recordId === recordId);
    if (record !== undefined && !record.published) {
      mergeReport.push(`held off the panel: ${recordId} — ${reason}`);
    }
  }

  const publishedRecords = records.filter((record) => record.published);
  const usedSourceIds = publishedSourceIds(records, narratives);
  const payloadSources = [...sources.values()]
    .filter((source) => usedSourceIds.has(source.sourceId))
    .sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  const region = buildRegion(scopeFile);

  const ledger: KoreaPilotLedger = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    region,
    records,
    sources: [...sources.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
    holds,
    searchLog,
    narratives,
    mergeReport,
  };
  const payload: KoreaPilotPayload = {
    schemaVersion: 1,
    region,
    records: publishedRecords,
    sources: payloadSources,
    narratives,
  };

  mkdirSync(BASE, { recursive: true });
  writeFileSync(OUT_LEDGER, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
  writeFileSync(OUT_PAYLOAD, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  const rawRows = fragments.reduce((sum, fragment) => sum + fragment.events.length, 0);
  console.info(
    `fragments: ${fragments.map((fragment) => `${fragment.producer}(${fragment.events.length})`).join(', ')}`,
  );
  console.info(
    `records: ${records.length} unique from ${rawRows} raw rows; ${mergeReport.length} clusters merged`,
  );
  console.info(
    `published: ${publishedRecords.length} records; sources ${sources.size} (payload ${payloadSources.length})`,
  );
  console.info(
    `holds ${holds.length}; search log ${searchLog.length}; narratives ${narratives.length}`,
  );
  console.info(`wrote ${OUT_LEDGER} and ${OUT_PAYLOAD}`);
}

main();
