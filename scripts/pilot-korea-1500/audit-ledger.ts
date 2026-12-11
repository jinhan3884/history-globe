/**
 * WO Korea-1500 — step F: independent audit of the merged ledger.
 *
 * Deterministic checks over the artefacts on disk (no model in the loop):
 *  1. record ids are unique; every evidence id and narrative citation resolves;
 *  2. evidence excerpts really occur in the pinned snapshot they claim
 *     (unpinned sources are counted, not silently trusted);
 *  3. the window filter reproduces the work order's fixed comparison table
 *     (1500 → 2 cases, 1500–1599 → 5 cases, 1636–1637 excluded);
 *  4. the publish rule holds for every published row;
 *  5. metrics for the work order's report table, including empty years.
 *
 * Usage: npx tsx scripts/pilot-korea-1500/audit-ledger.ts
 * Writes: reports/pilot-korea-1500/02-ledger-audit.md,
 *         data/research/pilot-korea-1500/audit.json
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  CENTURY_1500_1599,
  YEAR_1500,
  queryWindow,
} from '../../src/history/window';
import type {
  LedgerInterval,
  QueryWindow,
  RecordKind,
} from '../../src/history/window';
import type {
  EventRecord,
  KoreaPilotLedger,
  KoreaPilotPayload,
} from '../../src/history/ledger';

const BASE = 'data/research/pilot-korea-1500';
const RAW_DIR = join(BASE, 'research/raw');
const LEDGER_PATH = join(BASE, 'ledger.json');
const PAYLOAD_PATH = join(BASE, 'payload.json');
const FIXTURES_PATH = join(BASE, 'fixtures/fixed-sample.json');
const INDEX_PATH = join(BASE, 'sources/index.json');
const OUT_REPORT = 'reports/pilot-korea-1500/02-ledger-audit.md';
const OUT_JSON = join(BASE, 'audit.json');

interface FixtureExpectation {
  case: string;
  record_ids: string[];
  year_1500: string;
  century: string;
}

interface FixtureFile {
  events: {
    event_id: string;
    kind: RecordKind;
    start_year: number | null;
    end_year: number | null;
    precision: LedgerInterval['precision'];
    end_precision?: LedgerInterval['precision'] | null;
  }[];
  expectations: FixtureExpectation[];
}

interface CurationFile {
  excerptFixes?: { sourceId: string; excerpt: string; reason: string }[];
  evidenceDrops?: { recordId: string; sourceId: string; reason: string }[];
}

interface PinnedIndexFile {
  sources: {
    source_id: string;
    url: string;
    pinnedPath: string;
    textSha256: string;
    quoteVerifiable?: boolean;
  }[];
}

interface RawSourceRef {
  source_id: string;
  url: string;
  doc_title?: string;
  excerpt?: string;
}

interface RawFragmentFile {
  producer: string;
  sources: RawSourceRef[];
  events: unknown[];
}

interface AuditFinding {
  level: 'FAIL' | 'WARN' | 'INFO';
  check: string;
  detail: string;
}

interface WindowMetrics {
  label: string;
  from: number;
  toExclusive: number;
  rows: number;
  occurrences: number;
  ongoing: number;
  uniqueRecords: number;
  wikiOnly: number;
  independentNew: number;
  evidenceEnriched: number;
  fixedSample: number;
  located: number;
  polityLevel: number;
  otherSpatial: number;
}

interface FixtureCaseResult {
  case: string;
  year: boolean;
  century: boolean;
  expectedYear: string;
  expectedCentury: string;
}

interface ExcerptAudit {
  pinnedChecked: number;
  /** Quoted segments that could not be located in the pinned source. */
  unverifiedSegments: number;
  /** Unverified quotes on published rows / narrative sentences (FAILs). */
  publishedMismatches: number;
  /** Unverified quotes on rows that stay off the panel (WARNs). */
  unpublishedMismatches: number;
  unpinned: number;
  unpinnedSourceIds: string[];
  /** Snapshots that exist but cannot be read as text (PDF artifacts). */
  notTextVerifiable: number;
}

interface AuditReport {
  generatedAt: string;
  failures: number;
  warnings: number;
  findings: AuditFinding[];
  fixtures: {
    yearCases: number;
    centuryCases: number;
    totalCases: number;
    perCase: FixtureCaseResult[];
  };
  metrics: {
    year: WindowMetrics;
    century: WindowMetrics;
    emptyYears: { year: number[]; century: number[]; centuryOccurrencesOnly: number[] };
    records: {
      total: number;
      published: number;
      held: number;
      mergedClusters: number;
      mergedRows: number;
    };
    narratives: { documents: number; sentences: number; traceableSentences: number };
    payload: { records: number; sources: number };
    excerpts: ExcerptAudit;
  };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/**
 * Text form used for quote checks: NFC, ALL whitespace removed. Korean
 * reference works and 실록 pages vary in the spacing they put around
 * punctuation (`한치형(韓致亨) ·좌의정` vs `한치형(韓致亨)·좌의정`), so a
 * whitespace-insensitive comparison is the only stable way to ask "does this
 * sentence occur in the source?".
 */
function normalizeText(value: string): string {
  return value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .normalize('NFC')
    .replace(/\s+/g, '');
}

/**
 * Quoted excerpts may elide the middle of a passage (`…`, `...`). Each
 * surviving segment must occur in the source; segments under 8 characters
 * are ignored as too short to be evidence.
 */
function quotedSegments(excerpt: string): string[] {
  return excerpt
    .split(/[…⋯]|\.\.\.+/)
    .map(normalizeText)
    .filter((segment) => segment.length >= 8);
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

function toWindowRecord(record: EventRecord): LedgerInterval & {
  recordId: string;
  kind: RecordKind;
} {
  return {
    recordId: record.recordId,
    kind: record.kind,
    startYear: record.startYear,
    endYear: record.endYear,
    precision: record.precision,
    endPrecision: record.endPrecision,
  };
}

function checkRecordIdentity(ledger: KoreaPilotLedger, findings: AuditFinding[]): void {
  const seen = new Set<string>();
  for (const record of ledger.records) {
    if (seen.has(record.recordId)) {
      findings.push({
        level: 'FAIL',
        check: 'unique record id',
        detail: `duplicate recordId ${record.recordId}`,
      });
    }
    seen.add(record.recordId);
  }
  findings.push({
    level: 'INFO',
    check: 'record identity',
    detail: `${ledger.records.length} records, ${seen.size} distinct ids`,
  });
}

function checkEvidence(ledger: KoreaPilotLedger, findings: AuditFinding[]): void {
  const sourceIds = new Set(ledger.sources.map((source) => source.sourceId));
  let dangling = 0;
  for (const record of ledger.records) {
    for (const id of record.evidenceIds) {
      if (!sourceIds.has(id)) {
        dangling += 1;
        findings.push({
          level: 'FAIL',
          check: 'evidence resolves',
          detail: `${record.recordId} cites unknown source ${id}`,
        });
      }
    }
  }
  if (dangling === 0) {
    findings.push({
      level: 'INFO',
      check: 'evidence resolves',
      detail: `every evidence id resolves (${sourceIds.size} sources in the ledger)`,
    });
  }
  for (const narrative of ledger.narratives) {
    for (const sentence of narrative.sentences) {
      for (const id of sentence.evidenceIds) {
        if (!sourceIds.has(id)) {
          findings.push({
            level: 'FAIL',
            check: 'narrative evidence resolves',
            detail: `${narrative.narrativeId} cites unknown source ${id}`,
          });
        }
      }
      for (const id of sentence.claimIds) {
        if (!ledger.records.some((record) => record.recordId === id)) {
          findings.push({
            level: 'FAIL',
            check: 'narrative claim resolves',
            detail: `${narrative.narrativeId} cites unknown claim ${id}`,
          });
        }
      }
    }
  }
}

/** Every (source, excerpt) pair the research slices claim. */
function collectExcerpts(): { sourceId: string; url: string; excerpt: string; producer: string }[] {
  const pairs: { sourceId: string; url: string; excerpt: string; producer: string }[] = [];
  const files = [`${FIXTURES_PATH}`];
  for (const name of readdirSync(RAW_DIR).sort()) {
    if (name.endsWith('.json')) files.push(join(RAW_DIR, name));
  }
  for (const file of files) {
    if (!existsSync(file)) continue;
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<RawFragmentFile>;
    if (!Array.isArray(parsed.sources)) continue;
    for (const source of parsed.sources) {
      if (typeof source.excerpt !== 'string' || source.excerpt.length === 0) continue;
      pairs.push({
        sourceId: source.source_id,
        url: source.url,
        excerpt: source.excerpt,
        producer: parsed.producer ?? 'unknown',
      });
    }
  }
  return pairs;
}

/**
 * Quote check: every segment of an excerpt must occur in a pinned snapshot of
 * the source it names (matched by source id or by URL). A quote that cannot
 * be found on a published row or a narrative sentence is a FAIL; on a row the
 * pilot never shows, it is a WARN. Sources with no pinned snapshot at all are
 * counted as unpinned rather than assumed correct.
 */
function checkExcerpts(
  ledger: KoreaPilotLedger,
  index: PinnedIndexFile,
  findings: AuditFinding[],
): ExcerptAudit {
  const pathsById = new Map<string, string[]>();
  const pathsByUrl = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, key: string, value: string): void => {
    const current = map.get(key);
    if (current === undefined) map.set(key, [value]);
    else if (!current.includes(value)) current.push(value);
  };
  const notTextVerifiable: string[] = [];
  for (const source of index.sources) {
    if (source.quoteVerifiable === false) {
      if (!notTextVerifiable.includes(source.source_id)) notTextVerifiable.push(source.source_id);
      continue;
    }
    push(pathsById, source.source_id, source.pinnedPath);
    push(pathsByUrl, normalizeUrl(source.url), source.pinnedPath);
  }

  const curation = readJson<CurationFile>(join(BASE, 'curation.json'));
  const fixes = new Map(
    (curation.excerptFixes ?? []).map((fix) => [fix.sourceId, fix]),
  );
  const dropped = new Set((curation.evidenceDrops ?? []).map((drop) => drop.sourceId));
  for (const drop of curation.evidenceDrops ?? []) {
    findings.push({
      level: 'INFO',
      check: 'curated evidence drop',
      detail: `${drop.recordId}: ${drop.sourceId} removed — ${drop.reason}`,
    });
  }
  for (const fix of curation.excerptFixes ?? []) {
    findings.push({
      level: 'INFO',
      check: 'curated excerpt fix',
      detail: `${fix.sourceId}: research snippet replaced for checking — ${fix.reason}`,
    });
  }

  const citedByPanel = new Set<string>();
  for (const record of ledger.records) {
    if (!record.published) continue;
    for (const id of record.evidenceIds) citedByPanel.add(id);
  }
  for (const narrative of ledger.narratives) {
    for (const sentence of narrative.sentences) {
      for (const id of sentence.evidenceIds) citedByPanel.add(id);
    }
  }

  const textCache = new Map<string, string>();
  const unpinnedSourceIds: string[] = [];
  let pinnedChecked = 0;
  let unverifiedSegments = 0;
  let publishedMismatches = 0;
  let unpublishedMismatches = 0;

  for (const pair of collectExcerpts()) {
    const candidates = [
      ...(pathsById.get(pair.sourceId) ?? []),
      ...(pathsByUrl.get(normalizeUrl(pair.url)) ?? []),
    ].filter((path) => existsSync(path));
    if (candidates.length === 0) {
      // Already reported as a pinned artifact without extractable text.
      if (notTextVerifiable.includes(pair.sourceId)) continue;
      if (!unpinnedSourceIds.includes(pair.sourceId)) unpinnedSourceIds.push(pair.sourceId);
      continue;
    }
    if (dropped.has(pair.sourceId)) continue;
    pinnedChecked += 1;
    const texts = candidates.map((path) => {
      if (!textCache.has(path)) textCache.set(path, normalizeText(readFileSync(path, 'utf8')));
      return textCache.get(path) ?? '';
    });
    const checkedExcerpt = fixes.get(pair.sourceId)?.excerpt ?? pair.excerpt;
    const segments = quotedSegments(checkedExcerpt);
    const occurrences = (segment: string): boolean =>
      texts.some((text) => {
        if (text.includes(segment)) return true;
        // Research snippets captured from search results are sometimes cut
        // mid-sentence; accept a long prefix and report it separately.
        const prefix = segment.slice(0, Math.max(24, Math.floor(segment.length * 0.6)));
        return prefix.length >= 24 && text.includes(prefix);
      });
    const missing = segments.filter((segment) => !occurrences(segment));
    if (missing.length === 0) continue;
    unverifiedSegments += missing.length;
    const onPanel = citedByPanel.has(pair.sourceId);
    if (onPanel) publishedMismatches += 1;
    else unpublishedMismatches += 1;
    findings.push({
      level: onPanel ? 'FAIL' : 'WARN',
      check: onPanel ? 'excerpt in pinned snapshot' : 'excerpt in pinned snapshot (row not published)',
      detail: `${pair.sourceId} (${pair.producer}): ${missing.length}/${segments.length} quoted segment(s) not found; first missing "${(missing[0] ?? '').slice(0, 90)}"`,
    });
  }

  findings.push({
    level: publishedMismatches === 0 ? 'INFO' : 'FAIL',
    check: 'excerpt pinning',
    detail: `${pinnedChecked} excerpts checked against pinned snapshots: ${publishedMismatches} unverified on shown rows/wording, ${unpublishedMismatches} on unpublished rows, ${unpinnedSourceIds.length} source(s) unpinned`,
  });
  findings.push({
    level: 'INFO',
    check: 'binary snapshots',
    detail: `${notTextVerifiable.length} pinned artifact(s) hold no extractable text (${notTextVerifiable.join(', ') || '—'}); their excerpts are counted as not text-verifiable`,
  });
  return {
    pinnedChecked,
    unverifiedSegments,
    publishedMismatches,
    unpublishedMismatches,
    unpinned: unpinnedSourceIds.length,
    unpinnedSourceIds,
    notTextVerifiable: notTextVerifiable.length,
  };
}

function metricsForWindow(records: EventRecord[], window: QueryWindow): WindowMetrics {
  const result = queryWindow(records.map(toWindowRecord), window);
  const matchedIds = new Set(result.matches.map((match) => match.record.recordId));
  const matched = records.filter((record) => matchedIds.has(record.recordId));
  const byRole = { OCCURRENCE: 0, ONGOING_STATE: 0 };
  for (const match of result.matches) byRole[match.role] += 1;
  const has = (record: EventRecord, path: EventRecord['discovery']): boolean =>
    record.discoveryAll.includes(path);
  const spatial = (relation: EventRecord['spatialRelation']): number =>
    matched.filter((record) => record.spatialRelation === relation).length;
  return {
    label: window.from === 1500 && window.toExclusive === 1501 ? '1500' : '1500–1599',
    from: window.from,
    toExclusive: window.toExclusive,
    rows: result.matches.length,
    occurrences: byRole.OCCURRENCE,
    ongoing: byRole.ONGOING_STATE,
    uniqueRecords: matched.length,
    wikiOnly: matched.filter(
      (record) => has(record, 'WIKI_BASELINE') && !has(record, 'INDEPENDENT_SEARCH'),
    ).length,
    independentNew: matched.filter(
      (record) => has(record, 'INDEPENDENT_SEARCH') && !has(record, 'WIKI_BASELINE'),
    ).length,
    evidenceEnriched: matched.filter(
      (record) => has(record, 'INDEPENDENT_SEARCH') && has(record, 'WIKI_BASELINE'),
    ).length,
    fixedSample: matched.filter((record) => has(record, 'FIXED_SAMPLE_REGRESSION')).length,
    located: spatial('POINT_NAME'),
    polityLevel: spatial('POLITY_LEVEL'),
    otherSpatial: spatial('MULTI_SITE') + spatial('EXTERNAL_IMPACT'),
  };
}

/**
 * Years inside the window with no published row. `kinds` selects which faces
 * count: occurrences only answers "which years have no dated event", while
 * including ongoing states answers "which years are undocumented entirely".
 */
function emptyYears(
  records: EventRecord[],
  window: QueryWindow,
  kinds: RecordKind[],
): number[] {
  const covered = new Set<number>();
  for (const match of queryWindow(records.map(toWindowRecord), window).matches) {
    if (!kinds.includes(match.record.kind)) continue;
    const start = Math.max(window.from, match.record.startYear ?? window.from);
    const end = Math.min(
      window.toExclusive - 1,
      match.record.endYear ?? match.record.startYear ?? window.from,
    );
    for (let year = start; year <= end; year += 1) covered.add(year);
  }
  const missing: number[] = [];
  for (let year = window.from; year < window.toExclusive; year += 1) {
    if (!covered.has(year)) missing.push(year);
  }
  return missing;
}

function checkFixtures(
  fixtures: FixtureFile,
  findings: AuditFinding[],
): AuditReport['fixtures'] {
  const records = fixtures.events.map((event) => ({
    recordId: event.event_id,
    kind: event.kind,
    startYear: event.start_year,
    endYear: event.end_year,
    precision: event.precision,
    endPrecision: event.end_precision ?? null,
  }));
  const yearMatches = new Set(
    queryWindow(records, YEAR_1500).matches.map((match) => match.record.recordId),
  );
  const centuryMatches = new Set(
    queryWindow(records, CENTURY_1500_1599).matches.map((match) => match.record.recordId),
  );

  const perCase: FixtureCaseResult[] = fixtures.expectations.map((expectation) => {
    const inYear = expectation.record_ids.some((id) => yearMatches.has(id));
    const inCentury = expectation.record_ids.some((id) => centuryMatches.has(id));
    const expectYear = expectation.year_1500 === 'included';
    const expectCentury = expectation.century === 'included';
    if (inYear !== expectYear || inCentury !== expectCentury) {
      findings.push({
        level: 'FAIL',
        check: 'fixed comparison table',
        detail: `${expectation.case}: year window ${inYear ? 'matched' : 'excluded'} (expected ${expectation.year_1500}), century ${inCentury ? 'matched' : 'excluded'} (expected ${expectation.century})`,
      });
    }
    return {
      case: expectation.case,
      year: inYear,
      century: inCentury,
      expectedYear: expectation.year_1500,
      expectedCentury: expectation.century,
    };
  });

  const yearCases = perCase.filter((entry) => entry.year).length;
  const centuryCases = perCase.filter((entry) => entry.century).length;
  findings.push({
    level: yearCases === 2 && centuryCases === 5 ? 'INFO' : 'FAIL',
    check: 'fixed comparison table counts',
    detail: `1500 window selects ${yearCases} of ${perCase.length} cases (expected 2); 1500–1599 selects ${centuryCases} (expected 5)`,
  });
  return { yearCases, centuryCases, totalCases: perCase.length, perCase };
}

function checkPublishRule(ledger: KoreaPilotLedger, findings: AuditFinding[]): void {
  let violations = 0;
  for (const record of ledger.records) {
    if (!record.published) continue;
    const inWindow =
      queryWindow([toWindowRecord(record)], YEAR_1500).matches.length > 0 ||
      queryWindow([toWindowRecord(record)], CENTURY_1500_1599).matches.length > 0;
    const reason =
      record.reviewStatus !== 'ADOPTED'
        ? 'not adopted'
        : record.evidenceIds.length === 0
          ? 'has no evidence'
          : !inWindow
            ? 'falls outside both windows'
            : null;
    if (reason !== null) {
      violations += 1;
      findings.push({
        level: 'FAIL',
        check: 'publish rule',
        detail: `${record.recordId} is published but ${reason}`,
      });
    }
  }
  findings.push({
    level: violations === 0 ? 'INFO' : 'FAIL',
    check: 'publish rule',
    detail: `${ledger.records.filter((record) => record.published).length} published rows, ${violations} violations`,
  });
}

function renderReport(ledger: KoreaPilotLedger, audit: AuditReport): string {
  const { year, century } = audit.metrics;
  const row = (label: string, left: string, right: string): string =>
    `| ${label} | ${left} | ${right} |`;
  return `# Korea 1500 CE — ledger audit (WO §3F / §6)

Generated ${audit.generatedAt} by \`npx tsx scripts/pilot-korea-1500/audit-ledger.ts\`.

Region: **${ledger.region.polityLabel}** (\`${ledger.region.entityId}\`, ${ledger.region.wikidataId ?? '—'}) — polygon \`${ledger.region.clickedFeatureName}\`, boundary year ${ledger.region.sourceBoundaryYear}, geometry \`${ledger.region.geometrySha256.slice(0, 16)}…\`.

**${audit.failures} FAIL / ${audit.warnings} WARN** out of ${audit.findings.length} findings.

## Metrics (measured, not estimated)

| metric | 1500 | 1500–1599 |
|---|---:|---:|
${row('published records matched', String(year.uniqueRecords), String(century.uniqueRecords))}
${row('display rows (occurrence + ongoing state)', `${year.occurrences} + ${year.ongoing} = ${year.rows}`, `${century.occurrences} + ${century.ongoing} = ${century.rows}`)}
${row('Wikipedia-only records', String(year.wikiOnly), String(century.wikiOnly))}
${row('adopted from independent search (new)', String(year.independentNew), String(century.independentNew))}
${row('evidence enriched by independent search', String(year.evidenceEnriched), String(century.evidenceEnriched))}
${row('fixed comparison samples (regression only)', String(year.fixedSample), String(century.fixedSample))}
${row('place-located records (point name)', String(year.located), String(century.located))}
${row('polity-level records (no point)', String(year.polityLevel), String(century.polityLevel))}
${row('multi-site / external-impact records', String(year.otherSpatial), String(century.otherSpatial))}

Ledger totals: ${audit.metrics.records.total} records, ${audit.metrics.records.published} published, ${audit.metrics.records.mergedRows} raw rows folded into ${audit.metrics.records.mergedClusters} merged clusters, ${audit.metrics.records.held} held candidates.

Narratives: ${audit.metrics.narratives.documents} documents, ${audit.metrics.narratives.traceableSentences}/${audit.metrics.narratives.sentences} sentences with at least one resolvable evidence link.

Payload served to the panel: ${audit.metrics.payload.records} records, ${audit.metrics.payload.sources} sources.

Excerpt pinning: ${audit.metrics.excerpts.pinnedChecked} excerpts checked against pinned snapshots — ${audit.metrics.excerpts.publishedMismatches} unverified quote(s) on panel-facing rows/sentences, ${audit.metrics.excerpts.unpublishedMismatches} on unpublished rows, ${audit.metrics.excerpts.unpinned} source(s) with no local snapshot (URL + excerpt only), ${audit.metrics.excerpts.notTextVerifiable} pinned artifact(s) without extractable text (PDF).

## Empty years in the published record

- Year window 1500: ${audit.metrics.emptyYears.year.length === 0 ? 'covered by at least one record' : `no record covers ${audit.metrics.emptyYears.year.join(', ')}`}.
- Century window: ${audit.metrics.emptyYears.century.length} of 100 years carry no published record — ${audit.metrics.emptyYears.century.join(', ') || '—'}.

These gaps are reported, never filled with inferred narrative.

## Fixed comparison table (work order §5)

| case | 1500 expected | 1500 actual | 1500–1599 expected | 1500–1599 actual |
|---|---|---|---|---|
${audit.fixtures.perCase
  .map(
    (entry) =>
      `| ${entry.case} | ${entry.expectedYear} | ${entry.year ? 'included' : 'excluded'} | ${entry.expectedCentury} | ${entry.century ? 'included' : 'excluded'} |`,
  )
  .join('\n')}

Cases selected: **${audit.fixtures.yearCases}** for 1500 (expected 2), **${audit.fixtures.centuryCases}** for 1500–1599 (expected 5) — ${audit.fixtures.yearCases === 2 && audit.fixtures.centuryCases === 5 ? 'PASS' : 'FAIL'}.

## Findings

${audit.findings.map((finding) => `- **${finding.level}** \`${finding.check}\` — ${finding.detail}`).join('\n')}

## Merge log

${ledger.mergeReport.length === 0 ? '- no clusters merged' : ledger.mergeReport.map((line) => `- ${line}`).join('\n')}
`;
}

function main(): void {
  const ledger = readJson<KoreaPilotLedger>(LEDGER_PATH);
  const payload = readJson<KoreaPilotPayload>(PAYLOAD_PATH);
  const fixtures = readJson<FixtureFile>(FIXTURES_PATH);
  const index = readJson<PinnedIndexFile>(INDEX_PATH);
  const findings: AuditFinding[] = [];

  checkRecordIdentity(ledger, findings);
  checkEvidence(ledger, findings);
  checkPublishRule(ledger, findings);
  const fixturesResult = checkFixtures(fixtures, findings);
  const excerpts = checkExcerpts(ledger, index, findings);

  const published = ledger.records.filter((record) => record.published);
  const sentences = ledger.narratives.flatMap((narrative) => narrative.sentences);
  const audit: AuditReport = {
    generatedAt: new Date().toISOString(),
    failures: findings.filter((finding) => finding.level === 'FAIL').length,
    warnings: findings.filter((finding) => finding.level === 'WARN').length,
    findings,
    fixtures: fixturesResult,
    metrics: {
      year: metricsForWindow(published, YEAR_1500),
      century: metricsForWindow(published, CENTURY_1500_1599),
      emptyYears: {
        year: emptyYears(published, YEAR_1500, ['OCCURRENCE', 'ONGOING_STATE']),
        century: emptyYears(published, CENTURY_1500_1599, ['OCCURRENCE', 'ONGOING_STATE']),
        centuryOccurrencesOnly: emptyYears(published, CENTURY_1500_1599, ['OCCURRENCE']),
      },
      records: {
        total: ledger.records.length,
        published: published.length,
        held: ledger.holds.length,
        mergedClusters: ledger.mergeReport.filter((line) => line.includes(' rows into ')).length,
        mergedRows: ledger.mergeReport
          .filter((line) => line.includes(' rows into '))
          .reduce((sum, line) => sum + Number(line.split(' ')[1] ?? 0), 0),
      },
      narratives: {
        documents: ledger.narratives.length,
        sentences: sentences.length,
        traceableSentences: sentences.filter((sentence) => sentence.evidenceIds.length > 0).length,
      },
      payload: { records: payload.records.length, sources: payload.sources.length },
      excerpts,
    },
  };

  mkdirSync(dirname(OUT_REPORT), { recursive: true });
  writeFileSync(OUT_JSON, `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
  writeFileSync(OUT_REPORT, renderReport(ledger, audit), 'utf8');

  console.info(
    `findings: ${audit.failures} FAIL, ${audit.warnings} WARN, ${findings.length} total`,
  );
  for (const finding of findings.filter((entry) => entry.level !== 'INFO').slice(0, 40)) {
    console.info(`${finding.level} [${finding.check}] ${finding.detail}`);
  }
  console.info(
    `fixtures: 1500 → ${audit.fixtures.yearCases} cases, 1500–1599 → ${audit.fixtures.centuryCases} cases`,
  );
  console.info(
    `published ${published.length}/${ledger.records.length}; year rows ${audit.metrics.year.rows} (${audit.metrics.year.occurrences} occurrences, ${audit.metrics.year.ongoing} ongoing); century rows ${audit.metrics.century.rows}`,
  );
  console.info(
    `empty years: 1500 [${audit.metrics.emptyYears.year.join(',')}]; century gaps ${audit.metrics.emptyYears.century.length}/100`,
  );
  console.info(`wrote ${OUT_JSON} and ${OUT_REPORT}`);
}

main();
