/**
 * WO Korea-1500 — evidence collection (work-order steps A + C support).
 *
 * Reuses the repository's own collectors through their existing CLI entry
 * points, instead of inventing a second retrieval path:
 *   - `03a_collect_wikipedia.ts` → revision-pinned article text
 *   - `03b_collect_wikidata.ts`  → statement-level snapshot
 * Both are invoked as child processes because they run their CLI at import
 * time; their checkpoints are redirected into the pilot directory so the
 * shared pipeline ledgers are never touched.
 * The one source the pipeline does not cover yet — 한국민족문화대백과사전
 * (encykorea.aks.ac.kr) — is fetched here and stored with its raw HTML hash.
 *
 * Declarative input: `data/research/pilot-korea-1500/evidence-plan.json`.
 * Output: `data/research/pilot-korea-1500/sources/` (per-source snapshot +
 * raw HTML) and `.../sources/index.json` (the source ledger's pin map).
 *
 * Usage: npx tsx scripts/pilot-korea-1500/collect-sources.ts [--only <source_id>]
 */

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_RETRY, fetchWithRetry } from '../history-pipeline/collection-helpers.ts';
import { searchWikidataEntity } from '../../src/knowledge/wikidata';

const PLAN_PATH = 'data/research/pilot-korea-1500/evidence-plan.json';
const SOURCES_DIR = 'data/research/pilot-korea-1500/sources';
const INDEX_PATH = join(SOURCES_DIR, 'index.json');
const TSX_CLI = join('node_modules', 'tsx', 'dist', 'cli.mjs');
const USER_AGENT =
  'history-atlas-korea-pilot/0.1 (offline research snapshot; contact: repository owner)';

interface WikipediaPlanEntry {
  source_id: string;
  lang: string;
  title: string;
  entityId: string | null;
}

interface WikidataPlanEntry {
  source_id: string;
  qid: string;
}

interface WikidataSearchPlanEntry {
  source_id: string;
  search: string;
  lang: string;
}

interface EncykoreaPlanEntry {
  source_id: string;
  articleId: string;
}

interface WebPlanEntry {
  source_id: string;
  url: string;
  docTitle: string;
  publisher?: string;
  /** Set when the artifact is already on disk (e.g. an offline 03a cache). */
  localPath?: string;
}

interface WikitextPlanEntry {
  source_id: string;
  lang: string;
  title: string;
  docTitle: string;
}

interface EvidencePlan {
  region: string;
  regionLabel: string;
  wikipedia: WikipediaPlanEntry[];
  wikidata: WikidataPlanEntry[];
  wikidataSearch: WikidataSearchPlanEntry[];
  encykorea: EncykoreaPlanEntry[];
  web?: WebPlanEntry[];
  wikitext?: WikitextPlanEntry[];
}

/** One pinned source: what the ledger references and the audit verifies. */
export interface PinnedSource {
  source_id: string;
  kind: 'wikipedia' | 'wikidata' | 'encykorea' | 'web' | 'wikitext';
  url: string;
  docTitle: string;
  lang: string | null;
  /** Path to the snapshot the audit reads text from. */
  pinnedPath: string;
  revisionId: number | null;
  fetchedAt: string;
  textChars: number;
  /** sha256 of the stored text (substring checks read this exact text). */
  textSha256: string;
  /**
   * `false` when the artifact cannot back a quote claim: a PDF (no text
   * extraction here) or a page that served only a JavaScript interstitial.
   * The quote audit counts these as not verifiable instead of as mismatches.
   */
  quoteVerifiable: boolean;
  notes: string;
}

/** On-disk shape written by 03a's `writeCache` (only the fields used here). */
interface WikipediaCacheFile {
  revisionId?: number;
  fetchedAt?: string;
  article?: {
    title: string;
    canonicalUrl: string;
    lead: string;
    sections: {
      title: string | null;
      body: string | null;
      paragraphs?: { text: string }[];
    }[];
  };
}

/** On-disk shape written by 03b's `writeCache`. */
interface WikidataCacheFile {
  fetchedAt?: string;
  snapshot?: {
    qid: string;
    labels: Record<string, { value: string }>;
    descriptions: Record<string, { value: string }>;
    claims: Record<string, unknown[]>;
  };
}

interface PinnedSourceIndex {
  schemaVersion: number;
  generatedAt: string;
  sources: PinnedSource[];
}

const REQUEST_INIT: RequestInit = { headers: { 'user-agent': USER_AGENT } };

/** One polite HTTP GET: the repo's retry/backoff policy, no extra copies. */
async function fetchText(url: string, label: string): Promise<string> {
  const response = await fetchWithRetry(url, DEFAULT_RETRY, globalThis.fetch, REQUEST_INIT);
  if (response === null) {
    throw new Error(`${label}: request failed after retries`);
  }
  return response.text();
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Path-safe, collision-free name for a source id. Percent-encoding keeps the
 * mapping reversible: Korean titles of equal length must not collide (an
 * earlier slug-style sanitiser mapped 중종반정 and 임진왜란 to one path).
 */
function safeDirName(sourceId: string): string {
  return encodeURIComponent(sourceId);
}

function sourceDir(sourceId: string): string {
  return join(SOURCES_DIR, 'cache', safeDirName(sourceId));
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (match, body: string) => {
      if (body.startsWith('#x') || body.startsWith('#X')) {
        return String.fromCodePoint(parseInt(body.slice(2), 16));
      }
      if (body.startsWith('#')) {
        return String.fromCodePoint(parseInt(body.slice(1), 10));
      }
      return NAMED_ENTITIES[body] ?? match;
    },
  );
}

/** Deterministic HTML → plain text; the audit's substring checks run on this. */
function htmlToText(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const withBreaks = withoutScripts
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|section|td|tr)>/gi, '\n');
  return decodeEntities(withBreaks.replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function writeText(path: string, text: string): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

function runCollector(script: string, args: string[]): void {
  const result = spawnSync(process.execPath, [TSX_CLI, script, ...args], {
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(
      `${script} failed (exit ${result.status ?? 'null'}): ${(result.stderr || result.stdout || '').slice(0, 400)}`,
    );
  }
}

function onlyJsonFile(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter(
    (name) => name.endsWith('.json') && name !== 'checkpoint.json',
  );
  return files[0] ?? null;
}

/** `action=query&prop=extracts&explaintext` page result (formatversion=2). */
interface WikipediaExtractPage {
  pageid: number;
  title: string;
  lastrevid: number;
  extract?: string;
}

interface WikipediaExtractResponse {
  query?: { pages?: WikipediaExtractPage[] };
}

/** Wikimedia rate-limits bursts (HTTP 429); pace and retry politely. */
async function fetchPlaintextExtract(
  lang: string,
  title: string,
): Promise<WikipediaExtractPage> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|info&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}&format=json&formatversion=2`;
  const raw = await fetchText(url, `Wikipedia extract ${lang}:${title}`);
  const body = JSON.parse(raw) as WikipediaExtractResponse;
  const page = body.query?.pages?.[0];
  if (page === undefined || page.extract === undefined) {
    throw new Error(`Wikipedia extract ${lang}:${title}: page or extract missing`);
  }
  return page;
}

async function pinWikipedia(
  entry: WikipediaPlanEntry,
  refresh: boolean,
): Promise<PinnedSource> {
  const pinnedPath = join(
    SOURCES_DIR,
    'wikipedia',
    `${safeDirName(entry.source_id)}.txt`,
  );
  const cacheDir = sourceDir(entry.source_id);
  const cachedText =
    existsSync(pinnedPath) && !refresh ? readFileSync(pinnedPath, 'utf8') : null;

  if (cachedText === null || refresh) {
    runCollector('scripts/history-pipeline/03a_collect_wikipedia.ts', [
      '--entity',
      entry.source_id,
      '--title',
      entry.title,
      '--lang',
      entry.lang,
      '--cache-dir',
      cacheDir,
      '--checkpoint',
      join(cacheDir, 'checkpoint.json'),
    ]);
  }
  const cacheName = onlyJsonFile(cacheDir);
  if (cacheName === null) {
    throw new Error(`Wikipedia collection produced no cache for ${entry.source_id}`);
  }
  const cache = JSON.parse(
    readFileSync(join(cacheDir, cacheName), 'utf8'),
  ) as WikipediaCacheFile;
  const article = cache.article;
  if (article === undefined) {
    throw new Error(`Wikipedia cache for ${entry.source_id} has no article`);
  }

  // The 03a collector's prose cleaning is tuned for English infobox-heavy
  // country articles and truncates some Korean articles, so the pinned
  // evidence text is the article's own plaintext extract, fetched once and
  // then reused (`--refresh` re-fetches). Its revision id comes from the
  // collector cache when available.
  const page =
    cachedText === null ? await fetchPlaintextExtract(entry.lang, article.title) : null;
  const text = cachedText ?? `${page?.title ?? article.title}\n${page?.extract ?? ''}`.trim();
  writeText(pinnedPath, text);
  const revisionId = cache.revisionId ?? page?.lastrevid ?? null;
  return {
    source_id: entry.source_id,
    kind: 'wikipedia',
    url: article.canonicalUrl,
    docTitle: article.title,
    lang: entry.lang,
    pinnedPath,
    revisionId,
    fetchedAt: new Date().toISOString(),
    textChars: text.length,
    textSha256: sha256(text),
    quoteVerifiable: true,
    notes: `plaintext extract of ${entry.lang}:${article.title}${cachedText === null ? '' : ' (reused from disk)'}; 03a cache ${join(cacheDir, cacheName)} (revid ${String(cache.revisionId)})`,
  };
}

/** Statement-level rendering: the audit quotes lines from this exact text. */
function renderClaims(qid: string, snapshot: WikidataCacheFile['snapshot']): string {
  if (snapshot === undefined) return '';
  const lines: string[] = [`${qid} statements`];
  for (const [property, statements] of Object.entries(snapshot.claims)) {
    for (const statement of statements) {
      lines.push(`${property} ${JSON.stringify(statement)}`);
    }
  }
  return lines.join('\n');
}

async function pinWikidata(
  qid: string,
  sourceId: string,
  note: string,
  refresh: boolean,
): Promise<PinnedSource> {
  const cacheDir = sourceDir(sourceId);
  const pinnedPath = join(SOURCES_DIR, 'wikidata', `${qid}.txt`);
  const cachedText =
    existsSync(pinnedPath) && !refresh ? readFileSync(pinnedPath, 'utf8') : null;
  if (cachedText === null || refresh) {
    runCollector('scripts/history-pipeline/03b_collect_wikidata.ts', [
      '--qid',
      qid,
      '--entity',
      sourceId,
      '--cache-dir',
      cacheDir,
      '--checkpoint',
      join(cacheDir, 'checkpoint.json'),
    ]);
  }
  const cacheFile = onlyJsonFile(cacheDir);
  if (cacheFile === null) {
    throw new Error(`Wikidata collection produced no cache for ${qid}`);
  }
  const cache = JSON.parse(
    readFileSync(join(cacheDir, cacheFile), 'utf8'),
  ) as WikidataCacheFile;
  const snapshot = cache.snapshot;
  if (snapshot === undefined) {
    throw new Error(`Wikidata cache for ${qid} has no snapshot`);
  }
  const label = snapshot.labels.en?.value ?? snapshot.labels.ko?.value ?? qid;
  const description =
    snapshot.descriptions.en?.value ?? snapshot.descriptions.ko?.value ?? '';
  const text =
    cachedText ?? `${qid} ${label}\n${description}\n\n${renderClaims(qid, snapshot)}`;
  writeText(pinnedPath, text);
  return {
    source_id: sourceId,
    kind: 'wikidata',
    url: `https://www.wikidata.org/wiki/${qid}`,
    docTitle: `${qid} — ${label}`,
    lang: null,
    pinnedPath,
    revisionId: null,
    fetchedAt: cache.fetchedAt ?? new Date().toISOString(),
    textChars: text.length,
    textSha256: sha256(text),
    quoteVerifiable: true,
    notes: `${note}; ${Object.keys(snapshot.claims).length} properties${cachedText === null ? '' : '; text reused from disk'}`,
  };
}

async function pinEncykorea(
  entry: EncykoreaPlanEntry,
  refresh: boolean,
): Promise<PinnedSource> {
  const url = `https://encykorea.aks.ac.kr/Article/${entry.articleId}`;
  const rawPath = join(SOURCES_DIR, 'encykorea', `${entry.articleId}.html`);
  const pinnedPath = join(SOURCES_DIR, 'encykorea', `${entry.articleId}.txt`);
  const cachedText =
    existsSync(pinnedPath) && !refresh ? readFileSync(pinnedPath, 'utf8') : null;
  const html =
    cachedText === null || refresh
      ? await fetchText(url, `encykorea ${entry.articleId}`)
      : readFileSync(rawPath, 'utf8');
  if (cachedText === null || refresh) writeText(rawPath, html);

  const titleMatch = /<meta property="og:title" content="([^"]*)"/.exec(html);
  const descriptionMatch = /<meta property="og:description" content="([^"]*)"/.exec(html);
  const title = titleMatch === null ? entry.articleId : decodeEntities(titleMatch[1] ?? '');
  const description =
    descriptionMatch === null ? '' : decodeEntities(descriptionMatch[1] ?? '');

  const sectionPattern =
    /<h3 class="tit">([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3 class="tit">|$)/g;
  const sections: string[] = [];
  for (const match of html.matchAll(sectionPattern)) {
    const heading = htmlToText(match[1] ?? '');
    const body = htmlToText(match[2] ?? '');
    if (body.length > 0) sections.push(`${heading}\n${body}`);
  }
  const extracted = `${title}\n${description}\n\n${sections.join('\n\n')}`.trim();
  const text = cachedText ?? extracted;
  writeText(pinnedPath, text);
  return {
    source_id: entry.source_id,
    kind: 'encykorea',
    url,
    docTitle: title,
    lang: 'ko',
    pinnedPath,
    revisionId: null,
    fetchedAt: new Date().toISOString(),
    textChars: text.length,
    textSha256: sha256(text),
    quoteVerifiable: true,
    notes: `raw HTML ${rawPath} (sha256 ${sha256(html).slice(0, 16)}…, ${html.length} bytes)${cachedText === null ? '' : '; text reused from disk'}`,
  };
}

/**
 * Pinned text of an on-disk artifact. The file itself is the evidence — no
 * prose cleaning — so a quoted sentence that lives anywhere in the artifact
 * (including inside a JSON cache) can be verified.
 */
function localArtifactText(path: string): { text: string; revisionId: number | null } {
  const raw = readFileSync(path, 'utf8');
  try {
    const cache = JSON.parse(raw) as WikipediaCacheFile;
    return { text: raw, revisionId: cache.revisionId ?? null };
  } catch {
    return { text: raw, revisionId: null };
  }
}

/** `action=parse&prop=wikitext` article source text. */
async function pinWikitext(
  entry: WikitextPlanEntry,
  refresh: boolean,
): Promise<PinnedSource> {
  const pinnedPath = join(SOURCES_DIR, 'wikitext', `${safeDirName(entry.source_id)}.txt`);
  const cachedText =
    existsSync(pinnedPath) && !refresh ? readFileSync(pinnedPath, 'utf8') : null;
  let text = cachedText ?? '';
  let note = 'wikitext reused from disk';
  if (cachedText === null || refresh) {
    const url = `https://${entry.lang}.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(entry.title)}&prop=wikitext&redirects=1&format=json&formatversion=2`;
    const body = JSON.parse(await fetchText(url, `wikitext ${entry.source_id}`)) as {
      parse?: { wikitext?: string | { '*': string } };
    };
    const wikitext = body.parse?.wikitext;
    text =
      typeof wikitext === 'string' ? wikitext : (wikitext?.['*'] ?? '');
    if (text.length === 0) throw new Error(`wikitext ${entry.source_id}: empty response`);
    writeText(pinnedPath, text);
    note = `wikitext of ${entry.lang}:${entry.title} (${text.length} chars)`;
  }
  const articleUrl = `https://${entry.lang}.wikipedia.org/wiki/${encodeURIComponent(entry.title.replace(/ /g, '_'))}`;
  return {
    source_id: entry.source_id,
    kind: 'wikitext',
    url: articleUrl,
    docTitle: entry.docTitle,
    lang: entry.lang,
    pinnedPath,
    revisionId: null,
    fetchedAt: new Date().toISOString(),
    textChars: text.length,
    textSha256: sha256(text),
    quoteVerifiable: true,
    notes: note,
  };
}

/** A real reference page never yields less text than this. */
const MIN_REFERENCE_TEXT_CHARS = 200;

const BINARY_MARKER =
  'Binary artifact — no text extracted. The quote audit cannot verify excerpts against this snapshot.';

async function pinWeb(entry: WebPlanEntry, refresh: boolean): Promise<PinnedSource> {
  const pinnedPath = join(SOURCES_DIR, 'web', `${safeDirName(entry.source_id)}.txt`);
  const cachedText =
    existsSync(pinnedPath) && !refresh ? readFileSync(pinnedPath, 'utf8') : null;
  let revisionId: number | null = null;
  let text = cachedText ?? '';
  let note = 'fetched page text';
  // The flag must survive a reuse pass: a binary marker or a page that yielded
  // almost no text stays "not quote-verifiable" when read back from disk.
  const blockedArtifact =
    cachedText !== null &&
    (cachedText.startsWith(BINARY_MARKER) || cachedText.length < MIN_REFERENCE_TEXT_CHARS);
  let extractable = !blockedArtifact;

  if (cachedText === null || refresh) {
    if (entry.localPath !== undefined) {
      const artifact = localArtifactText(entry.localPath);
      text = artifact.text;
      revisionId = artifact.revisionId;
      note = `local artifact ${entry.localPath} (sha256 ${sha256(text).slice(0, 16)}…)`;
    } else {
      const response = await fetchWithRetry(
        entry.url,
        DEFAULT_RETRY,
        globalThis.fetch,
        REQUEST_INIT,
      );
      if (response === null) throw new Error(`web ${entry.source_id}: request failed after retries`);
      const contentType = response.headers.get('content-type') ?? '';
      if (/pdf/i.test(contentType)) {
        const bytes = Buffer.from(await response.arrayBuffer());
        const rawPath = join(SOURCES_DIR, 'web', `${safeDirName(entry.source_id)}.pdf`);
        mkdirSync(join(rawPath, '..'), { recursive: true });
        writeFileSync(rawPath, bytes);
        text = `${BINARY_MARKER}
source: ${entry.url}
bytes: ${bytes.length}
sha256: ${sha256(bytes.toString('latin1'))}`;
        extractable = false;
        note = `PDF artifact ${rawPath} (${bytes.length} bytes, type ${contentType}); text not extractable`;
      } else {
        const html = await response.text();
        text = htmlToText(html);
        note = `fetched page (raw ${html.length} bytes, sha256 ${sha256(html).slice(0, 16)}…)`;
        // Reference pages that answer with a JavaScript interstitial (or a
        // challenge page) leave almost no text; such a snapshot cannot back a
        // quote, so it is pinned but flagged instead of silently trusted.
        if (text.length < MIN_REFERENCE_TEXT_CHARS) {
          extractable = false;
          note = `fetch blocked: ${html.length} bytes of HTML yielded ${text.length} chars (JavaScript interstitial or challenge page)`;
        }
      }
    }
    writeText(pinnedPath, text);
  } else {
    note = 'text reused from disk';
  }

  return {
    source_id: entry.source_id,
    kind: 'web',
    url: entry.url,
    docTitle: entry.docTitle,
    lang: null,
    pinnedPath,
    revisionId,
    fetchedAt: new Date().toISOString(),
    textChars: text.length,
    textSha256: sha256(text),
    quoteVerifiable: extractable,
    notes: note,
  };
}

function readIndex(): PinnedSource[] {
  if (!existsSync(INDEX_PATH)) return [];
  const index = JSON.parse(readFileSync(INDEX_PATH, 'utf8')) as PinnedSourceIndex;
  return index.sources;
}

/**
 * One source id may legitimately hold several artifacts (a Wikipedia article
 * as plaintext AND as wikitext), so the index is keyed by source id + kind.
 */
function mergeIndex(sources: PinnedSource[]): PinnedSource[] {
  const key = (source: PinnedSource): string => `${source.source_id}::${source.kind}`;
  const byKey = new Map(readIndex().map((source) => [key(source), source]));
  for (const source of sources) byKey.set(key(source), source);
  return [...byKey.values()].sort((a, b) =>
    `${a.source_id}::${a.kind}`.localeCompare(`${b.source_id}::${b.kind}`),
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const onlyIndex = args.indexOf('--only');
  const only = onlyIndex === -1 ? null : (args[onlyIndex + 1] ?? null);
  const refresh = args.includes('--refresh');
  const wanted = (sourceId: string): boolean => only === null || only === sourceId;

  const plan = JSON.parse(readFileSync(PLAN_PATH, 'utf8')) as EvidencePlan;
  const collected: PinnedSource[] = [];

  for (const entry of plan.wikipedia) {
    if (!wanted(entry.source_id)) continue;
    const pinned = await pinWikipedia(entry, refresh);
    console.info(
      `wikipedia ${entry.source_id}: rev ${String(pinned.revisionId)} ${pinned.textChars} chars → ${pinned.pinnedPath}`,
    );
    collected.push(pinned);
  }

  for (const entry of plan.wikidata) {
    if (!wanted(entry.source_id)) continue;
    const pinned = await pinWikidata(entry.qid, entry.source_id, 'declared QID', refresh);
    console.info(`wikidata ${entry.source_id}: ${pinned.textChars} chars → ${pinned.pinnedPath}`);
    collected.push(pinned);
  }

  for (const entry of plan.wikidataSearch) {
    if (!wanted(entry.source_id)) continue;
    // Reuse the pinned snapshot when it exists: the search call is the only
    // reason to hit the API again.
    const existing = readIndex().find((source) => source.source_id === entry.source_id);
    if (existing !== undefined && !refresh) {
      console.info(`wikidata ${entry.source_id}: reused (${existing.docTitle})`);
      collected.push(existing);
      continue;
    }
    const results = await searchWikidataEntity(globalThis.fetch, entry.search, {
      lang: entry.lang,
      limit: 3,
    });
    const first = results[0];
    if (first === undefined) {
      console.info(`wikidata search "${entry.search}": no result (skipped)`);
      continue;
    }
    const pinned = await pinWikidata(
      first.qid,
      entry.source_id,
      `resolved by wbsearchentities "${entry.search}" (${entry.lang}) → ${first.qid} "${first.label ?? ''}"`,
      refresh,
    );
    console.info(
      `wikidata search "${entry.search}" → ${first.qid} (${first.label ?? ''}); ${pinned.textChars} chars`,
    );
    collected.push(pinned);
  }

  for (const entry of plan.encykorea) {
    if (!wanted(entry.source_id)) continue;
    const pinned = await pinEncykorea(entry, refresh);
    console.info(`encykorea ${entry.articleId}: "${pinned.docTitle}" ${pinned.textChars} chars`);
    collected.push(pinned);
  }

  for (const entry of plan.wikitext ?? []) {
    if (!wanted(entry.source_id)) continue;
    const pinned = await pinWikitext(entry, refresh);
    console.info(`wikitext ${entry.source_id}: ${pinned.textChars} chars → ${pinned.pinnedPath}`);
    collected.push(pinned);
  }

  for (const entry of plan.web ?? []) {
    if (!wanted(entry.source_id)) continue;
    const pinned = await pinWeb(entry, refresh);
    console.info(`web ${entry.source_id}: ${pinned.textChars} chars → ${pinned.pinnedPath}`);
    collected.push(pinned);
  }

  const merged = mergeIndex(collected);
  mkdirSync(SOURCES_DIR, { recursive: true });
  writeFileSync(
    INDEX_PATH,
    `${JSON.stringify({ schemaVersion: 1, generatedAt: new Date().toISOString(), sources: merged }, null, 2)}\n`,
    'utf8',
  );
  console.info(`index: ${merged.length} pinned source(s) → ${INDEX_PATH}`);
}

await main();
