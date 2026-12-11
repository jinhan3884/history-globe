/**
 * WO-N3 Stream D retrieval — Wikipedia History sections via the MediaWiki API.
 *
 * Network policy (WO-N3 constraints):
 *   - endpoint https://en.wikipedia.org/w/api.php, User-Agent header REQUIRED
 *   - ~1 request / 2 s (global rate limiter shared with wikidata-facts.ts)
 *   - every response cached under data/research/cache/wikipedia/<safe-title>.json
 *   - exactly one retry on failure, then honest failure surfaced to the caller
 *
 * Exported: fetchHistorySections(title) -> Array<{index, level, line, anchor, text}>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface HistorySection {
  /** MediaWiki parse section index (numeric string). */
  index: string;
  /** Heading level: 2 == `== Heading ==`, 3 == `=== Heading ===`. */
  level: number;
  /** Plain-text heading line (HTML stripped). */
  line: string;
  anchor: string;
  /** Plain text (HTML stripped, entities decoded) or null when not fetched. */
  text: string | null;
}

const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'ProjectAlexandria-WO-N3/1.0 (historical evidence workspace; local research script)';
const CACHE_DIR = 'data/research/cache/wikipedia';
const MIN_REQUEST_INTERVAL_MS = 2000;
/** How long a cached retrieval failure stays authoritative before the fetch is retried. */
const FAILURE_RETRY_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 30_000;

// ---------------------------------------------------------------------------
// Shared rate-limited fetch (also used by wikidata-facts.ts)
// ---------------------------------------------------------------------------

let lastRequestAt = 0;

const sleep = (ms: number): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
};

export async function fetchJsonRateLimited<T>(url: string): Promise<T> {
  const wait = MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    // one retry on failure per WO-N3 network contract; 429 honours Retry-After
    if (attempt === 1) await sleep(3000);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.status === 429) {
        lastError = `HTTP 429 for ${url}`;
        const retryAfter = Number.parseFloat(res.headers.get('retry-after') ?? '');
        await sleep(Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, 60_000) + 1000 : 15_000);
        continue;
      }
      if (!res.ok) {
        lastError = `HTTP ${res.status} for ${url}`;
        continue;
      }
      // Trusted self-hosted MediaWiki/Wikidata endpoints; callers own the response shape.
      return (await res.json()) as T;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

// ---------------------------------------------------------------------------
// HTML -> plain text
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', times: '×', deg: '°', middot: '·',
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, name: string) => NAMED_ENTITIES[name] ?? m);
}

/** Strip MediaWiki HTML down to plain text; drops references, tables, styles. */
export function stripHtml(html: string): string {
  let s = html;
  for (let prev = ''; prev !== s; ) {
    prev = s;
    s = s.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, ' '); // tables may nest -> peel innermost first
  }
  s = s
    .replace(/<(style|sup|sub)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\[edit\]/gi, '');
  return decodeEntities(s)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

interface WikipediaCache {
  title: string;
  fetchedAt: string;
  /** null sections array = retrieval failure recorded on a previous run. */
  sections: HistorySection[] | null;
  error?: string;
}

function safeTitle(title: string): string {
  return title.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 150).replace(/^_+|_+$/g, '') || 'untitled';
}

function readCache(path: string): WikipediaCache | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as WikipediaCache;
  } catch {
    return null;
  }
}

export function wikipediaCachePath(title: string): string {
  return join(CACHE_DIR, `${safeTitle(title)}.json`);
}

// ---------------------------------------------------------------------------
// Section retrieval
// ---------------------------------------------------------------------------

interface ApiSection {
  toclevel?: number;
  level?: string;
  line?: string;
  number?: string;
  index?: string;
  anchor?: string;
}

interface ApiParseResponse {
  error?: { info?: string };
  parse?: { title?: string; sections?: ApiSection[]; text?: string };
}

/** Candidate heading = history-relevant keyword stem or an explicit year token. */
export function isCandidateSection(heading: string): boolean {
  const KEYWORD_STEMS =
    /(histor|background|origin|formation|found|establish|prehistor|antiquit|archaeolog|independen|unificat|conquest|annexat|declin|\bfall|dissolut|collapse|dynast|empire|kingdom|sultanate|caliphate|khanate|period|era|ancient|medieval|settlement|migration|war|revolution|uprising|coloniz|colonial)/i;
  if (KEYWORD_STEMS.test(heading)) return true;
  return /\b\d{3,4}\s*(?:BCE?|AD|CE)?\b|\bc\.\s*\d{3,4}\b/i.test(heading);
}

/**
 * Fetch the section list of `title`, then fetch and strip the plain text of
 * every candidate section: level <= 3 heading that looks historically relevant
 * (history/origin/fall/... keyword stems or a year token in the heading), plus
 * subsections of such headings. Cached per title; idempotent; failures are
 * cached honestly (`sections: null`) and surface as a thrown error on first run.
 */
export async function fetchHistorySections(title: string): Promise<HistorySection[]> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = wikipediaCachePath(title);
  const cached = readCache(cachePath);
  if (cached && cached.sections !== null) return cached.sections;
  // a cached failure is retried after FAILURE_RETRY_MS so transient errors (HTTP 429) heal
  const failureIsFresh =
    cached && cached.sections === null && Date.now() - Date.parse(cached.fetchedAt) < FAILURE_RETRY_MS;
  if (failureIsFresh) return []; // previously failed, honestly

  try {
    const sectionsUrl = `${WIKI_API}?action=parse&page=${encodeURIComponent(title)}&prop=sections&format=json&formatversion=2&redirects=1`;
    // Trusted MediaWiki API envelope; `error`/`parse` are narrowed explicitly below.
    const doc = await fetchJsonRateLimited<ApiParseResponse>(sectionsUrl);
    if (doc.error) throw new Error(doc.error.info ?? 'parse error');
    const apiSections = doc.parse?.sections ?? [];

    // API `number` gives "2" / "2.1"; a subsection inherits its parent's candidacy.
    const numbers = apiSections.map((s) => (typeof s.number === 'string' ? s.number : ''));
    const candidate = apiSections.map((s) => isCandidateSection(stripHtml(s.line ?? '')));
    for (let i = 0; i < apiSections.length; i++) {
      if (candidate[i]) continue;
      const own = numbers[i];
      const dot = own.indexOf('.');
      if (dot > 0) {
        const parentAt = numbers.indexOf(own.slice(0, dot));
        if (parentAt >= 0 && candidate[parentAt]) candidate[i] = true;
      }
    }

    const sections: HistorySection[] = [];
    for (let i = 0; i < apiSections.length; i++) {
      const s = apiSections[i];
      if (typeof s.index !== 'string' || !/^\d+$/.test(s.index)) continue;
      sections.push({
        index: s.index,
        level: Number(s.level ?? '2'),
        line: stripHtml(s.line ?? ''),
        anchor: s.anchor ?? '',
        text: null,
      });
      if (!candidate[i]) continue;
      const textUrl = `${WIKI_API}?action=parse&page=${encodeURIComponent(title)}&section=${encodeURIComponent(s.index)}&prop=text&format=json&formatversion=2&redirects=1`;
      const secDoc = await fetchJsonRateLimited<ApiParseResponse>(textUrl);
      if (secDoc.error) throw new Error(`section ${s.index}: ${secDoc.error.info ?? 'parse error'}`);
      sections[sections.length - 1].text = stripHtml(secDoc.parse?.text ?? '');
    }

    const cache: WikipediaCache = { title, fetchedAt: new Date().toISOString(), sections };
    writeFileSync(cachePath, JSON.stringify(cache, null, 1));
    return sections;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const cache: WikipediaCache = {
      title,
      fetchedAt: new Date().toISOString(),
      sections: null,
      error: message,
    };
    writeFileSync(cachePath, JSON.stringify(cache, null, 1));
    throw new Error(`Wikipedia retrieval failed for "${title}": ${message}`);
  }
}
