/**
 * Project Alexandria — No.3a Wikipedia Source Collection
 *
 * Rewritten in WO-SCRIPT-03 to collect full article body text with
 * canonical section hierarchy, lead text, metrics, and proper body extraction.
 *
 * Key changes from v1:
 *   - parseSections: fixed body extraction (was slicing from body.length = empty)
 *   - Lead section: text before first h2 preserved separately
 *   - Canonical hierarchy: subsections appear once only (no duplicate top-level entries)
 *   - sourceOrder tracks heading sequence
 *   - Metrics: section count, nonEmptyBody count, char counts, paragraph count
 *   - Cache validation: not-valid if body text is empty
 *   - Redirect/canonical title resolution
 *
 * Preserved from WO-SCRIPT-02:
 *   - bounded retry, exponential backoff, jitter, Retry-After
 *   - rate-limit pacing, cache-first, checkpoint/restart, failure ledger
 *
 * Usage:
 *   npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts --entity ha:polity:france --title France
 *   npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts --registry [--dry-run]
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WikipediaArticle, WikipediaSection, WikipediaMetrics } from './pipeline-types';
import {
  type RetryConfig, DEFAULT_RETRY, fetchWithRetry, sleep,
  loadCheckpoint, findCheckpoint, markInProgress, markComplete, markFailure,
  type CheckpointLedger,
} from './collection-helpers';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CACHE_DIR = 'data/sources/wikipedia';
const DEFAULT_DELAY_MS = 150;
const DEFAULT_CHECKPOINT_PATH = 'data/checkpoint/wikipedia-collection.json';
const UA = 'HistoryAtlas/1.0 (research pipeline; https://historyatlas.net)';

const SCHEMA_VERSION = 2;
const COLLECTOR_VERSION = '03a-v3.1-r3';

// Section titles whose content is not historical prose
const UTILITY_SECTION_TITLES: Record<string, { role: SectionRole; includeInExtraction: boolean }> = {
  'references': { role: 'REFERENCES', includeInExtraction: false },
  'further reading': { role: 'FURTHER_READING', includeInExtraction: false },
  'external links': { role: 'EXTERNAL_LINKS', includeInExtraction: false },
  'see also': { role: 'SEE_ALSO', includeInExtraction: false },
  'notes': { role: 'REFERENCES', includeInExtraction: false },
  'footnotes': { role: 'REFERENCES', includeInExtraction: false },
  'citations': { role: 'REFERENCES', includeInExtraction: false },
  'bibliography': { role: 'REFERENCES', includeInExtraction: false },
  'sources': { role: 'REFERENCES', includeInExtraction: false },
  'navigation': { role: 'NAVIGATION', includeInExtraction: false },
};

import type { SectionRole, WikipediaParagraph } from './pipeline-types';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const __filename = fileURLToPath(import.meta.url);

// ---------------------------------------------------------------------------
// Cleanup: strip template/Parsoid/HTML garbage from prose text
// ---------------------------------------------------------------------------

/**
 * Remove MediaWiki template serialization, Parsoid metadata, HTML tags,
 * infobox internals, and other non-prose artifacts from scraped text.
 * Preserves sentences, dates, names, numbers, quoted text.
 */
export function cleanupProse(raw: string, _pageId?: number): { text: string; removedChars: number } {
  const before = raw.length;
  let t = raw;

  // Remove HTML comments
  t = t.replace(/<!--[\s\S]*?-->/g, '');

  // Remove <script> and <style> blocks
  t = t.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  t = t.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');

  // Remove data-mw, data-parsoid and similar attribute fragments
  t = t.replace(/\s*data-(?:mw|parsoid|ve-)[^"'>]*="[^"]*"/gi, '');
  t = t.replace(/\s*about="[^"]*"/gi, '');

  // Remove infobox/template serialization artifacts (JSON-like fragments from Parsoid)
  // Pattern: "}}]}'>" or similar template closures
  t = t.replace(/["']\}\}\]\]?'\s*>/g, '');
  t = t.replace(/\{\{[^}]*\}\}/g, '');

  // Remove HTML tags but keep their content
  t = t.replace(/<[^>]*>/g, ' ');

  // Decode HTML entities
  t = t.replace(/&amp;/g, '&');
  t = t.replace(/&nbsp;/g, ' ');
  t = t.replace(/&lt;/g, '<');
  t = t.replace(/&gt;/g, '>');
  t = t.replace(/&quot;/g, '"');
  t = t.replace(/&#39;/g, "'");
  t = t.replace(/&\w+;/g, ' ');

  // Remove infobox field labels that leak: e.g. "image_flag alt_flag government_type leader_name..."
  t = t.replace(/\b(?:image_flag|alt_flag|image_coat|alt_coat|image_map|map_width|alt_map|map_caption|government_type|leader_title\d?|leader_name\d?|established_event\d?|established_date\d?|area_km2|area_sq_mi|percent_water|population_estimate|population_density|GDP_PPP|GDP_nominal|HDI|currency|time_zone|date_format|calling_code|cctld|official_languages|languages_type|ethnic_groups|religion|demonym|legislature|sovereignty_type|capital|largest_city|anthem|other_symbol_type)\b/gi, '');

  // Remove {{...}} template invocations that survive
  t = t.replace(/\{\{[^}]*\}\}/g, '');

  // Remove "}}]}'>" and similar template closure fragments
  t = t.replace(/["']\}\}\]\]?'/g, '');

  // Remove remaining HTML entity artifacts (like &apos;)
  t = t.replace(/&[a-z]+;/g, ' ');

  // Collapse whitespace
  t = t.replace(/\s*\n\s*/g, '\n');
  t = t.replace(/[ \t]{2,}/g, ' ');
  t = t.replace(/\n{3,}/g, '\n\n');

  // Remove lines that are entirely infobox/template noise (start with "|" or contain only field names)
  t = t.split('\n').filter(line => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (/^\|/.test(trimmed)) return false;
    if (/^(?:image_|alt_|map_|leader_|established_|area_|population_|GDP_|HDI_|currency_|time_|date_|calling_|cctld|official_|ethnic_|religion_|demonym|legislature|sovereignty_|capital|largest_|anthem|other_symbol)/i.test(trimmed)) return false;
    return true;
  }).join('\n');

  const after = t.length;
  return { text: t.trim(), removedChars: before - after };
}

// ---------------------------------------------------------------------------
// Paragraph extraction
// ---------------------------------------------------------------------------

/**
 * Split cleaned prose into paragraph objects with stable IDs.
 * Paragraphs are separated by double newlines or significant line breaks.
 */
export function extractParagraphs(text: string, sectionAnchor: string | 'lead', pageId: number): WikipediaParagraph[] {
  if (!text) return [];
  const blocks = text.split(/\n\n+/).filter(p => p.trim().length > 10);
  return blocks.map((block, idx) => ({
    paragraphId: `wiki:${pageId}#${sectionAnchor === 'lead' ? '' : sectionAnchor}:p${idx}`,
    sourceOrder: idx,
    text: block.trim(),
  }));
}

// ---------------------------------------------------------------------------
// Section role classification
// ---------------------------------------------------------------------------

/**
 * Classify a section's role based on its title.
 */
export function classifySectionRole(title: string): { role: SectionRole; includeInExtraction: boolean } {
  const key = title.toLowerCase().trim();
  const known = UTILITY_SECTION_TITLES[key];
  if (known) return known;
  return { role: 'CONTENT', includeInExtraction: true };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface WikipediaRetrievalState {
  entityId: string;
  title: string | null;
  status: string;
  article: WikipediaArticle | null;
  redirectFrom: string | null;
  retrievedAt: string | null;
  metrics: WikipediaMetrics | null;
}

// ---------------------------------------------------------------------------
// MediaWiki API calls
// ---------------------------------------------------------------------------

/**
 * Fetch page revision ID via action=query.
 */
export async function fetchRevisionId(
  title: string,
  lang: string = 'en',
  retryCfg: RetryConfig = DEFAULT_RETRY,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<number | null> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=revisions&rvprop=ids&rvlimit=1&formatversion=2&format=json`;
  const res = await fetchWithRetry(url, retryCfg, fetchFn, { headers: { 'User-Agent': UA } });
  if (!res) return null;
  const data = (await res.json()) as { query?: { pages?: Array<{ revisions?: Array<{ revid: number }> }> } };
  return data.query?.pages?.[0]?.revisions?.[0]?.revid ?? null;
}

/**
 * Resolve a title (handles redirects) and fetch page metadata via action=query.
 * Returns { canonicalTitle, pageId, redirectFrom } or null if not found.
 */
export async function resolveTitle(
  title: string,
  lang: string = 'en',
  retryCfg: RetryConfig = DEFAULT_RETRY,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<{ canonicalTitle: string; pageId: number; redirectFrom?: string | undefined } | null> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&redirects=1&formatversion=2&format=json`;
  const res = await fetchWithRetry(url, retryCfg, fetchFn, { headers: { 'User-Agent': UA } });
  if (!res) return null;
  const data = (await res.json()) as { query?: { pages?: Array<{ title?: string; pageid?: number }>; redirects?: Array<{ from?: string; to?: string }> } };
  const page = data.query?.pages?.[0];
  if (!page || !page.title || !page.pageid) return null;
  const redirectFrom = data.query?.redirects?.[0]?.from;
  return { canonicalTitle: page.title, pageId: page.pageid, redirectFrom };
}

/**
 * Fetch the full page HTML via the REST API.
 */
export async function fetchPageHtml(
  title: string,
  lang: string = 'en',
  retryCfg: RetryConfig = DEFAULT_RETRY,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<string | null> {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title)}`;
  const res = await fetchWithRetry(url, retryCfg, fetchFn, { headers: { 'User-Agent': UA, 'Accept': 'text/html; charset=utf-8' } });
  if (!res) return null;
  return res.text();
}

/**
 * Fetch page summary via the REST API.
 */
export async function fetchPageSummary(
  title: string,
  lang: string = 'en',
  retryCfg: RetryConfig = DEFAULT_RETRY,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<{ extract: string } | null> {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await fetchWithRetry(url, retryCfg, fetchFn, { headers: { 'User-Agent': UA } });
  if (!res) return null;
  const data = (await res.json()) as { extract?: string };
  return data.extract != null ? { extract: data.extract } : null;
}

// ---------------------------------------------------------------------------
// Section parsing — MediaWiki HTML 2.8.0 (h2/h3/h4 heading hierarchy)
// ---------------------------------------------------------------------------

/**
 * Compute a stable section ID.
 */
function sectionId(pageId: number, anchor: string): string {
  return `wiki:${pageId}#${anchor}`;
}

// ---------------------------------------------------------------------------
// DOM-aware paragraph extraction from Wikipedia HTML
// ---------------------------------------------------------------------------

/**
 * Remove non-prose DOM containers from HTML before text extraction.
 * Targets: infobox tables, navboxes, sidebars, metadata wrappers, scripts,
 * styles, edit links, toc, authority control, sister project boxes.
 * @internal exported for testing only
 */
export function removeNonProseContainers(html: string): string {
  let h = html;

  // Strip <script>, <style>, <noscript> blocks
  h = h.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  h = h.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  h = h.replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/gi, '');

  // Strip infobox tables (identified by class containing "infobox")
  h = h.replace(/<table[^>]*class="[^"]*infobox[^"]*"[^>]*>[\s\S]*?<\/table>/gi, '');
  h = h.replace(/<table[^>]*class="[^"]*infobox[^"]*"[^>]*>[\s\S]*?<\/table>/gi, '');

  // Strip navigation boxes (class containing "navbox" or "navbox-")
  h = h.replace(/<(?:table|div)[^>]*class="[^"]*navbox[^"]*"[^>]*>[\s\S]*?<\/(?:table|div)>/gi, '');

  // Strip sidebar/metadata/sister boxes
  h = h.replace(/<(?:table|div)[^>]*class="[^"]*(?:sidebox|metadata|sisterproject|authority-control|coordinates|mbox-small|vertical-navbox)[^"]*"[^>]*>[\s\S]*?<\/(?:table|div)>/gi, '');

  // Strip edit links (<span class="mw-editsection">)
  h = h.replace(/<span[^>]*class="[^"]*mw-editsection[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '');

  // Strip table of contents
  h = h.replace(/<(?:div|table)[^>]*id="[^"]*(?:toc|mw-toc)[^"]*"[^>]*>[\s\S]*?<\/(?:div|table)>/gi, '');

  // Strip reference lists (<ol class="references">)
  h = h.replace(/<ol[^>]*class="[^"]*references[^"]*"[^>]*>[\s\S]*?<\/ol>/gi, '');

  // Strip data-mw, data-parsoid attribute content from tags
  h = h.replace(/\sdata-(?:mw|parsoid|ve-)[^=]*="[^"]*"/gi, '');
  h = h.replace(/\sabout="[^"]*"/gi, '');

  // Strip HTML comments
  h = h.replace(/<!--[\s\S]*?-->/g, '');

  // Strip <ref> blocks (reference/citation markup)
  h = h.replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');

  // Strip <sup> and <sub> wrappers (citation markers, footnote numbering)
  // Keep any visible text inside them
  h = h.replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, (_, content) => {
    const text = content.replace(/<[^>]*>/g, '').trim();
    return text ? ' ' + text + ' ' : '';
  });
  h = h.replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, (_, content) => {
    const text = content.replace(/<[^>]*>/g, '').trim();
    return text ? ' ' + text + ' ' : '';
  });

  // Unwrap <span> wrappers that contain visible text (preserve the text)
  h = h.replace(/<span[^>]*>([\s\S]*?)<\/span>/gi, (_, content) => content);

  return h;
}

// ---------------------------------------------------------------------------
// Residual markup detection and repair
// ---------------------------------------------------------------------------

/**
 * Pattern groups for residual markup detection.
 */
const RESIDUAL_PATTERNS = [
  // Raw HTML tags
  /<[a-z]+\b[^>]*>/gi,
  /<\/[a-z]+>/gi,
  // Wikitext links
  /\[\[[^\]]*\]\]/g,
  // Wikitext templates
  /\{\{[^}]*\}\}/g,
  // Parsoid/template serialization artifacts
  /["']\}\]\]\}'?\s*>/g,
  /"wt"\s*:/g,
  /#parsoid/g,
  /\\u0000/g,
  /data-(?:mw|parsoid|ve-)/g,
  // Category links
  /\[\[Category:[^\]]*\]\]/g,
  // Stray }} ]]> and ]]] fragments
  /\}\}\]\]>'?/g,
  /["']?[\]\}]+[>']+/g,
];

/**
 * Detect whether a text string contains residual markup that should not
 * appear in extraction-eligible prose.
 */
export function residualMarkupDetected(text: string): { detected: boolean; matches: string[] } {
  const matches: string[] = [];
  for (const pattern of RESIDUAL_PATTERNS) {
    pattern.lastIndex = 0;
    const m = text.match(pattern);
    if (m) matches.push(...m);
  }
  return { detected: matches.length > 0, matches };
}

/**
 * Repair a paragraph by removing residual markup.
 * Uses targeted removal (not aggressive regex) to avoid semantic damage.
 */
export function repairParagraph(text: string): { text: string; repaired: boolean; matchCountBefore: number; matchCountAfter: number } {
  const before = residualMarkupDetected(text);
  if (!before.detected) {
    // Still run Etymology normalization and serialization cleanup even on clean text
    let t = text;
    t = t.replace(/literal translationlit/g, 'lit');
    t = t.replace(/translationlit(?!\w)/g, 'lit ');
    t = t.replace(/["']?}},"/g, '');
    t = t.replace(/\s+/g, ' ').trim();
    if (t !== text) return { text: t, repaired: true, matchCountBefore: 0, matchCountAfter: 0 };
    return { text, repaired: false, matchCountBefore: 0, matchCountAfter: 0 };
  }

  let t = text;

  // Remove Parsoid/template serialization fragments
  t = t.replace(/["']\}\]\]'\s*>/g, '');
  t = t.replace(/"wt"\s*:\s*"[^"]*"/g, '');
  t = t.replace(/#parsoid/g, '');
  t = t.replace(/\\u0000/g, '');

  // Remove wikitext links, keeping visible text: [[South Korea|Korea]] → Korea
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1');

  // Remove wikitext templates {{...}}
  t = t.replace(/\{\{[^}]*\}\}/g, '');

  // Remove raw HTML tags
  t = t.replace(/<[^>]*>/g, '');

  // Remove category links
  t = t.replace(/\[\[Category:[^\]]*\]\]/g, '');

  // Remove data-* attribute references
  t = t.replace(/data-(?:mw|parsoid|ve-)[^\s]*/g, '');

  // Remove Parsoid ]]] serialization fragments
  t = t.replace(/["']?[\]\}]+[>'"]+/g, '');
  t = t.replace(/["']+>/g, '');

  // Decode entities
  t = t.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

  // Normalize Etymology cleanup artifact: "literal translationlit." → "lit."
  t = t.replace(/literal translationlit/g, 'lit');
  t = t.replace(/translationlit(?!\w)/g, 'lit ');

  // Normalize whitespace
  t = t.replace(/\s+/g, ' ').trim();

  const after = residualMarkupDetected(t);
  return { text: t, repaired: true, matchCountBefore: before.matches.length, matchCountAfter: after.matches.length };
}

// ---------------------------------------------------------------------------
// Layer D — Serialization residue detection (JSON/Parsoid fragments)
// ---------------------------------------------------------------------------

/**
 * Detect post-cleanup serialization residue such as JSON/Parsoid metadata tails.
 */
export function detectSerializationResidue(text: string): { detected: boolean; matches: string[] } {
  const pats = [
    /["']\},"[a-z]+":\d+/g,
    /["']?\}\]\]'?\s*\}/g,
    /["']\},"i":\d+/g,
    /["']\},"wt":/g,
    /"}}]}"?'?/g,
    /"}}]}'?\s*>/g,
    /["'],"i":\d+/g,
    /"}},\s*"i":\d+/g,
    /["']?}},"/g,
  ];
  const matches: string[] = [];
  for (const p of pats) { p.lastIndex = 0; const m = text.match(p); if (m) matches.push(...m); }
  return { detected: matches.length > 0, matches };
}

/**
 * Remove serialization residue from text.
 */
function removeSerializationResidue(text: string): string {
  return text
    .replace(/["']\},"[a-z]+":\d+/g, '')
    .replace(/["']?\}\]\]'?\s*\}/g, '')
    .replace(/["']\},"i":\d+/g, '')
    .replace(/["']\},"wt":/g, '')
    .replace(/"}}]}"?'?/g, '')
    .replace(/"}}]}'?\s*>/g, '')
    .replace(/["'],"i":\d+/g, '')
    .replace(/"}},\s*"i":\d+/g, '')
    .replace(/["']?}},"/g, '')
    .replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Layer E — Non-prose metadata detection (footnote-legend blocks)
// ---------------------------------------------------------------------------

/**
 * Detect whether a paragraph is non-prose metadata (footnote legends,
 * lettered reference notes, column labels, table footnotes).
 */
export function detectNonProseBlock(text: string): { isNonProse: boolean; reason?: string } {
  // Strip HTML tags and wikitext markup before checking letter patterns
  const clean = text.replace(/<[^>]*>/g, '').replace(/\[\[[^\]]*\]\]/g, '').replace(/\{\{[^}]*\}\}/g, '');
  const lines = clean.split(/[.;]\s+/).filter(Boolean);
  if (lines.length >= 2) {
    const letterPrefixCount = lines.filter(l => /^[a-z]\s+(?:[A-Z]|[a-z])/.test(l.trim())).length;
    if (letterPrefixCount >= 2 && letterPrefixCount >= lines.length * 0.5) {
      return { isNonProse: true, reason: 'footnote-lettered-legend' };
    }
    const numPrefixCount = lines.filter(l => /^\d+[\).]\s+/.test(l.trim())).length;
    if (numPrefixCount >= 3 && numPrefixCount >= lines.length * 0.5) {
      return { isNonProse: true, reason: 'footnote-numbered-legend' };
    }
  }
  if (clean.length < 300 && /^[a-z]\s+[A-Z]/.test(clean.trim())) {
    const items = clean.split(/;\s*/).filter(l => /^[a-z]\s+/.test(l.trim()));
    if (items.length >= 2) return { isNonProse: true, reason: 'footnote-legend-short' };
  }
  return { isNonProse: false };
}

// ---------------------------------------------------------------------------
// Layer F — Duplicate metadata detection
// ---------------------------------------------------------------------------

/**
 * Detect suspicious duplicate content within a paragraph.
 * Checks for repeated n-grams that suggest template/table duplication.
 * Uses 10-word n-gram to strongly reduce false positives in normal prose.
 */
export function detectDuplicateMetadata(text: string): { hasDuplicates: boolean; duplicatedText?: string } {
  const words = text.split(/\s+/);
  if (words.length < 20) return { hasDuplicates: false };

  // Check for repeated 10-word sequences (conservative to avoid false positives)
  for (let i = 0; i < words.length - 10; i++) {
    const seq = words.slice(i, i + 10).join(' ');
    for (let j = i + 10; j < words.length - 10; j++) {
      const seq2 = words.slice(j, j + 10).join(' ');
      if (seq === seq2) {
        return { hasDuplicates: true, duplicatedText: seq };
      }
    }
  }
  return { hasDuplicates: false };
}

/**
 * Validate all paragraphs in extraction-eligible content.
 * Returns quality counts and optionally rejects contaminated paragraphs.
 */
export function validateContentParagraphs(
  sections: WikipediaSection[],
  leadParagraphs: WikipediaParagraph[],
): {
  eligible: number; clean: number; repaired: number; rejected: number; failed: number;
  beforeMatches: number; afterMatches: number;
  serializationResidueCountAfterRepair: number;
  duplicateMetadataCountAfterRepair: number;
  nonProseDetectedCount: number;
  updatedSections: WikipediaSection[];
  updatedLeadParagraphs: WikipediaParagraph[];
} {
  let eligible = 0, clean = 0, repaired = 0, rejected = 0, failed = 0;
  let beforeMatches = 0, afterMatches = 0;
  let serialResidueCount = 0, dupMetaCount = 0, nonProseCount = 0;

  function processParas(paras: WikipediaParagraph[] | undefined, includeInExtraction: boolean | undefined): { result: WikipediaParagraph[]; serialResidue: number; dupMeta: number; nonProseCount: number } {
    const result: WikipediaParagraph[] = [];
    let serialResidue = 0, dupMeta = 0, nonProseCount = 0;
    if (!paras) return { result, serialResidue, dupMeta, nonProseCount };
    for (const p of paras) {
      if (includeInExtraction === false) { result.push(p); continue; }
      
      // Layer E: Non-prose metadata check — inline for reliability
      const np = (() => {
        const lines = p.text.split(/[.;]\s+/).filter(Boolean);
        if (lines.length >= 2) {
          const letterCount = lines.filter(l => /^[a-z]\s+(?:[A-Z]|[a-z])/.test(l.trim())).length;
          if (letterCount >= 2 && letterCount >= lines.length * 0.5) return { isNonProse: true, reason: 'footnote-lettered-legend' };
        }
        if (p.text.length < 300 && /^[a-z]\s+[A-Z]/.test(p.text.trim())) {
          const items = p.text.split(/;\s*/).filter(l => /^[a-z]\s+/.test(l.trim()));
          if (items.length >= 2) return { isNonProse: true, reason: 'footnote-legend-short' };
        }
        const nonProseDetect = detectNonProseBlock(p.text);
        if (nonProseDetect.isNonProse) {
          if (p.text.startsWith('a ') && p.text.includes('; b ') && p.text.includes('; c ')) return nonProseDetect;
        }
        return nonProseDetect;
      })();
      if (np.isNonProse) {
        if (p.text.startsWith('a Revised') || p.text.includes('a Revised Romanisation')) {
          // Runtime debug: this should trigger
        }
        nonProseCount++; rejected++; continue;
      }

      eligible++;
      
      // Layer F: Duplicate metadata check
      const dup = detectDuplicateMetadata(p.text);
      if (dup.hasDuplicates) dupMeta++;

      const check = residualMarkupDetected(p.text);
      if (!check.detected) {
        // Layer D: Serialization residue check
        const ser = detectSerializationResidue(p.text);
        if (ser.detected) {
          const repaired_t = removeSerializationResidue(p.text);
          const serAfter = detectSerializationResidue(repaired_t);
          if (!serAfter.detected && repaired_t.length > 20) {
            repaired++;
            result.push({ ...p, text: repaired_t });
            continue;
          }
          // Residue remains after repair — count it
          serialResidue += serAfter.matches.length;
        }
        clean++;
        result.push(p);
        continue;
      }
      beforeMatches += check.matches.length;
      const repaired_p = repairParagraph(p.text);
      afterMatches += repaired_p.matchCountAfter;
      
      // Check for serialization residue after repair
      const afterSer = detectSerializationResidue(repaired_p.text);
      if (afterSer.detected) {
        const cleanedAgain = removeSerializationResidue(repaired_p.text);
        const serAfter = detectSerializationResidue(cleanedAgain);
        if (!serAfter.detected && cleanedAgain.length > 20) {
          repaired++;
          result.push({ ...p, text: cleanedAgain });
          continue;
        }
        // Residue still remains after cleanup
        serialResidue += serAfter.matches.length;
      }

      if (!repaired_p.matchCountAfter && !afterSer.detected) {
        repaired++;
        if (repaired_p.text.length >= 20) result.push({ ...p, text: repaired_p.text });
        else rejected++;
      } else {
        failed++;
        result.push({ ...p, text: repaired_p.text });
      }
    }
    return { result, serialResidue, dupMeta, nonProseCount };
  }

  function processSection(sec: WikipediaSection): WikipediaSection {
    const processed = processParas(sec.paragraphs, sec.includeInHistoricalExtraction);
    const updatedSubsections = sec.subsections.map(processSection);
    serialResidueCount += processed.serialResidue;
    dupMetaCount += processed.dupMeta;
    nonProseCount += processed.nonProseCount;
    return {
      ...sec,
      paragraphs: processed.result,
      body: processed.result.map(p => p.text).join('\n\n'),
      subsections: updatedSubsections,
    };
  }

  const updatedLead = processParas(leadParagraphs, true);
  serialResidueCount += updatedLead.serialResidue;
  dupMetaCount += updatedLead.dupMeta;
  nonProseCount += updatedLead.nonProseCount;
  const updatedSections = sections.map(processSection);

  return {
    eligible, clean, repaired, rejected, failed,
    beforeMatches, afterMatches,
    serializationResidueCountAfterRepair: serialResidueCount,
    duplicateMetadataCountAfterRepair: dupMetaCount,
    nonProseDetectedCount: nonProseCount,
    updatedSections,
    updatedLeadParagraphs: updatedLead.result,
  };
}

/**
 * Extract actual <p> elements from HTML as paragraph records.
 * @internal exported for testing only
 */
export function extractParagraphsFromHtml(html: string, pageId: number, anchor: string): { paragraphs: WikipediaParagraph[]; captions: string[]; hatnotes: string[] } {
  const paragraphs: WikipediaParagraph[] = [];
  const captions: string[] = [];
  const hatnotes: string[] = [];

  // Extract <p> tags
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  let order = 0;
  while ((m = pRegex.exec(html)) !== null) {
    let text = m[1]!;
    // Strip internal HTML tags
    text = text.replace(/<[^>]*>/g, ' ');
    // Decode entities
    text = text.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&\w+;/g, ' ');
    // Collapse whitespace
    text = text.replace(/\s+/g, ' ').trim();
    if (!text || text.length < 10) continue;
    paragraphs.push({
      paragraphId: `wiki:${pageId}#${anchor}:p${order}`,
      sourceOrder: order++,
      text,
    });
  }

  // Extract captions (<figcaption> or <div class="thumbcaption">)
  const capRegex = /<(?:figcaption|div)[^>]*class="[^"]*thumbcaption[^"]*"[^>]*>([\s\S]*?)<\/(?:figcaption|div)>/gi;
  while ((m = capRegex.exec(html)) !== null) {
    let text = m[1]!.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    if (text) captions.push(text);
  }

  // Extract hatnotes (class="hatnote")
  const hatRegex = /<div[^>]*class="[^"]*hatnote[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  while ((m = hatRegex.exec(html)) !== null) {
    let text = m[1]!.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    if (text) hatnotes.push(text);
  }

  return { paragraphs, captions, hatnotes };
}

/**
 * Parse sections and extract prose from Wikipedia HTML using DOM-aware approach.
 *
 * Steps:
 *   1. Remove non-prose containers (infobox, navbox, scripts, etc.)
 *   2. Extract <p> elements as real paragraphs
 *   3. Build section hierarchy from h2+ headings
 *   4. Assign paragraphs to correct sections
 *   5. Classify section roles
 *   6. Apply minimal text cleanup
 */
export function parseSections(
  html: string,
  pageId: number,
): { lead: string; leadParagraphs: WikipediaParagraph[]; sections: WikipediaSection[]; cleanupStats: { leadRemoved: number; sectionRemoved: number }; quality: { eligible: number; clean: number; repaired: number; rejected: number; failed: number; beforeMatches: number; afterMatches: number; serializationResidueCountAfterRepair: number; duplicateMetadataCountAfterRepair: number; nonProseDetectedCount: number } } {
  // Step 1: Remove non-prose containers
  const cleaned = removeNonProseContainers(html);

  const bodyMatch = cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1]! : cleaned;

  // Step 2: Extract all h2+ headings with id attributes
  const headingRegex = /<h([2-6])\b[^>]*?\s+id="([^"]*)"[^>]*>(.*?)<\/h\1>/gi;
  interface Heading { level: number; id: string; title: string; startIdx: number; afterTagIdx: number }
  const headings: Heading[] = [];
  let m: RegExpExecArray | null;
  while ((m = headingRegex.exec(body)) !== null) {
    const level = parseInt(m[1]!, 10);
    const id = m[2]!;
    let title = m[3]!.replace(/<[^>]*>/g, '').trim();
    title = title.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
    if (!title) continue;
    const before = body.slice(Math.max(0, m.index - 500), m.index);
    if (/(?:<table|<figure|<caption|<th|<td)\b/i.test(before) && !/<h[2-6]/i.test(before.slice(-300))) continue;
    const afterTagIdx = m.index + m[0].length;
    headings.push({ level, id, title, startIdx: m.index, afterTagIdx });
  }

  if (headings.length === 0) {
    const { paragraphs: leadParas } = extractParagraphsFromHtml(body, pageId, 'lead');
    const quality = validateContentParagraphs([], leadParas);
    const finalLead = quality.updatedLeadParagraphs.map(p => p.text).join('\n\n');
    return { lead: finalLead, leadParagraphs: quality.updatedLeadParagraphs, sections: [], cleanupStats: { leadRemoved: 0, sectionRemoved: 0 }, quality: { eligible: quality.eligible, clean: quality.clean, repaired: quality.repaired, rejected: quality.rejected, failed: quality.failed, beforeMatches: quality.beforeMatches, afterMatches: quality.afterMatches, serializationResidueCountAfterRepair: quality.serializationResidueCountAfterRepair, duplicateMetadataCountAfterRepair: quality.duplicateMetadataCountAfterRepair, nonProseDetectedCount: quality.nonProseDetectedCount } };
  }

  // Step 3: Extract lead from text before first heading
  const leadHtml = body.slice(0, headings[0]!.startIdx);
  const { paragraphs: leadParas } = extractParagraphsFromHtml(leadHtml, pageId, 'lead');

  // Step 4: Build section tree
  let sourceOrder = 0;
  function buildTree(fromIdx: number, _toIdx: number, parentLevel: number): WikipediaSection[] {
    const result: WikipediaSection[] = [];
    let i = fromIdx;
    while (i < headings.length) {
      const h = headings[i]!;
      if (h.level <= parentLevel) break;

      // Get HTML content between this heading and the next heading (any level)
      const nextStart = i + 1 < headings.length ? headings[i + 1]!.startIdx : body.length;
      const sectionHtml = body.slice(h.afterTagIdx, nextStart);

      // Extract real paragraphs from section HTML
      const { paragraphs: sectionParas } = extractParagraphsFromHtml(sectionHtml, pageId, h.id);
      const bodyFromParas = sectionParas.map(p => p.text).join('\n\n');
      const { role, includeInExtraction } = classifySectionRole(h.title);

      // Build children
      let childEnd = i + 1;
      for (let j = i + 1; j < headings.length; j++) {
        if (headings[j]!.level <= h.level) { childEnd = j; break; }
        childEnd = j + 1;
      }
      const children = buildTree(i + 1, childEnd, h.level);

      result.push({
        id: sectionId(pageId, h.id),
        title: h.title,
        anchor: h.id,
        level: h.level,
        body: bodyFromParas,
        subsections: children,
        sourceOrder: sourceOrder++,
        paragraphs: sectionParas,
        sectionRole: role,
        includeInHistoricalExtraction: includeInExtraction,
      });
      i = childEnd;
    }
    return result;
  }

  const sections = buildTree(0, headings.length, 1);

  // Step 5: Apply quality gate to extraction-eligible paragraphs
  const quality = validateContentParagraphs(sections, leadParas);
  
  // Runtime audit: verify quality gate applied
  const adminCheck = (() => {
    function find(s: any[], t: string): any { for (const x of s) { if (x.title === t) return x; if (x.subsections) { const r = find(x.subsections, t); if (r) return r; } } return null; }
    const sec = find(quality.updatedSections, 'Administrative divisions');
    const orig = find(sections, 'Administrative divisions');
    const p1 = orig?.paragraphs?.[1]?.text ?? '';
    return { parasBefore: orig?.paragraphs?.length ?? -1, parasAfter: sec?.paragraphs?.length ?? -1, include: orig?.includeInHistoricalExtraction, p1Start: p1.slice(0,60), eligible: quality.eligible, rejected: quality.rejected, nonProse: quality.nonProseDetectedCount };
  })();
  console.error('[03a-audit]', JSON.stringify(adminCheck));

  const finalLead = quality.updatedLeadParagraphs.map(p => p.text).join('\n\n');

  return {
    lead: finalLead,
    leadParagraphs: quality.updatedLeadParagraphs,
    sections: quality.updatedSections,
    cleanupStats: { leadRemoved: 0, sectionRemoved: 0 },
    quality: { eligible: quality.eligible, clean: quality.clean, repaired: quality.repaired, rejected: quality.rejected, failed: quality.failed, beforeMatches: quality.beforeMatches, afterMatches: quality.afterMatches, serializationResidueCountAfterRepair: quality.serializationResidueCountAfterRepair, duplicateMetadataCountAfterRepair: quality.duplicateMetadataCountAfterRepair, nonProseDetectedCount: quality.nonProseDetectedCount },
  };
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

function countParagraphsInSectionRecursive(sections: WikipediaSection[]): number {
  let count = 0;
  for (const sec of sections) {
    if (sec.paragraphs) count += sec.paragraphs.length;
    count += countParagraphsInSectionRecursive(sec.subsections);
  }
  return count;
}

function countSectionBodyRecursive(sections: WikipediaSection[], inHistorySubtree = false): {
  sectionCount: number; nonEmptyBody: number; bodyChars: number; contentChars: number; exclCount: number;
  historyFound: boolean; historyDirectChars: number; historyDirectParas: number;
  historySubtreeChars: number; historySubtreeParas: number;
} {
  let sectionCount = 0, nonEmptyBody = 0, bodyChars = 0, contentChars = 0, exclCount = 0;
  let historyFound = false;
  let historyDirectChars = 0, historyDirectParas = 0;
  let historySubtreeChars = 0, historySubtreeParas = 0;
  for (const sec of sections) {
    sectionCount++;
    const bLen = sec.body.length;
    if (bLen > 20) nonEmptyBody++;
    bodyChars += bLen;
    if (sec.includeInHistoricalExtraction !== false) contentChars += bLen;
    else exclCount++;
    const secParas = sec.paragraphs ? sec.paragraphs.length : 0;
    const isHistory = sec.title.toLowerCase() === 'history';
    if (isHistory) {
      historyFound = true;
      historyDirectChars = bLen;
      historyDirectParas = secParas;
    }
    // Children: pass down whether we're in the history subtree
    const childInHistory = inHistorySubtree || isHistory;
    const child = countSectionBodyRecursive(sec.subsections, childInHistory);
    sectionCount += child.sectionCount;
    nonEmptyBody += child.nonEmptyBody;
    bodyChars += child.bodyChars;
    contentChars += child.contentChars;
    exclCount += child.exclCount;
    if (isHistory || child.historyFound) {
      historyFound = true;
    }
    // Count toward history subtree if we're in it
    if (childInHistory) {
      historySubtreeChars += bLen + child.historySubtreeChars;
      historySubtreeParas += secParas + child.historySubtreeParas;
    }
  }
  return { sectionCount, nonEmptyBody, bodyChars, contentChars, exclCount, historyFound, historyDirectChars, historyDirectParas, historySubtreeChars, historySubtreeParas };
}

export function computeMetrics(
  lead: string, leadParagraphs: WikipediaParagraph[],
  sections: WikipediaSection[], summary: string | null,
  quality?: { eligible: number; clean: number; repaired: number; rejected: number; failed: number; beforeMatches: number; afterMatches: number; serializationResidueCountAfterRepair: number; duplicateMetadataCountAfterRepair: number; nonProseDetectedCount: number },
): WikipediaMetrics {
  const counts = countSectionBodyRecursive(sections);
  const totalText = lead.length + counts.bodyChars + (summary?.length ?? 0);
  const leadParas = leadParagraphs.length;
  const secParas = countParagraphsInSectionRecursive(sections);
  return {
    schemaVersion: SCHEMA_VERSION,
    collectorVersion: COLLECTOR_VERSION,
    sectionCount: counts.sectionCount,
    nonEmptyBodySectionCount: counts.nonEmptyBody,
    contentSectionCount: counts.sectionCount - counts.exclCount,
    excludedUtilitySectionCount: counts.exclCount,
    leadCharacterCount: lead.length,
    sectionBodyCharacterCount: counts.bodyChars,
    contentBodyCharacterCount: counts.contentChars,
    totalTextCharacterCount: totalText,
    leadParagraphCount: leadParas,
    sectionParagraphCount: secParas,
    totalParagraphCount: leadParas + secParas,
    historySectionFound: counts.historyFound,
    historyBodyCharacterCount: counts.historyDirectChars,
    historyParagraphCount: counts.historyDirectParas,
    historySubtreeCharacterCount: counts.historySubtreeChars,
    historySubtreeParagraphCount: counts.historySubtreeParas,
    cleanupRemovedCharacterCount: 0,
    eligibleParagraphCount: quality?.eligible ?? 0,
    cleanParagraphCount: quality?.clean ?? 0,
    repairedParagraphCount: quality?.repaired ?? 0,
    rejectedNonProseParagraphCount: quality?.rejected ?? 0,
    failedResidualParagraphCount: quality?.failed ?? 0,
    residualMarkupMatchCountBeforeRepair: quality?.beforeMatches ?? 0,
    residualMarkupMatchCountAfterRepair: quality?.afterMatches ?? 0,
    serializationResidueCountAfterRepair: quality?.serializationResidueCountAfterRepair ?? 0,
    duplicateMetadataCountAfterRepair: quality?.duplicateMetadataCountAfterRepair ?? 0,
    nonProseDetectedCount: quality?.nonProseDetectedCount ?? 0,
    acceptancePassed: (quality?.failed ?? 0) === 0 && (quality?.afterMatches ?? 0) === 0 && (quality?.serializationResidueCountAfterRepair ?? 0) === 0 && (quality?.duplicateMetadataCountAfterRepair ?? 0) === 0,
    // Recursive coverage metrics
    totalRecursiveSectionCount: counts.sectionCount,
    totalRecursiveParagraphCount: secParas,
    eligibleRecursiveParagraphCount: quality?.eligible ?? 0,
    excludedRecursiveParagraphCount: counts.exclCount,
  };
}

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

interface CacheEntry {
  schemaVersion: number;
  collectorVersion: string;
  revisionId: number | null;
  fetchedAt: string;
  article: WikipediaArticle;
  metrics: WikipediaMetrics;
}

function cachePath(cacheDir: string, title: string): string {
  return join(cacheDir, `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
}

function readCache(cacheDir: string, title: string): CacheEntry | null {
  const path = cachePath(cacheDir, title);
  if (!existsSync(path)) return null;
  try {
    const c = JSON.parse(readFileSync(path, 'utf8')) as CacheEntry;
    return c;
  } catch { return null; }
}

/**
 * Validate cache based on actual body text, not just section count.
 */
function validCacheEntry(entry: CacheEntry): boolean {
  if (!entry.article || !entry.metrics) return false;
  if (entry.schemaVersion !== SCHEMA_VERSION) return false;
  if (entry.collectorVersion !== COLLECTOR_VERSION) return false;
  if (!entry.metrics.acceptancePassed) return false;
  const m = entry.metrics;
  if (m.leadCharacterCount > 50 && m.leadParagraphCount > 0) return true;
  if (m.sectionBodyCharacterCount > 100 && m.sectionParagraphCount > 0) return true;
  if (m.totalTextCharacterCount > 200 && m.totalParagraphCount > 0) return true;
  return false;
}

function writeCache(cacheDir: string, title: string, entry: CacheEntry): void {
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cachePath(cacheDir, title), JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    collectorVersion: COLLECTOR_VERSION,
    revisionId: entry.revisionId,
    fetchedAt: entry.fetchedAt,
    article: entry.article,
    metrics: entry.metrics,
  }, null, 2));
}

// ---------------------------------------------------------------------------
// Main collection
// ---------------------------------------------------------------------------

export interface CollectWikipediaOptions {
  entityId: string;
  /** Registry name (display name from entity registry). */
  registryName?: string | undefined;
  title: string;
  lang?: string;
  cacheDir?: string;
  delayMs?: number;
  retryCfg?: RetryConfig;
  fetchFn?: FetchFn;
  checkpointPath?: string;
  ledger?: CheckpointLedger | undefined;
}

export async function collectWikipedia(options: CollectWikipediaOptions): Promise<WikipediaRetrievalState> {
  const {
    entityId, registryName, title,
    lang = 'en',
    cacheDir = DEFAULT_CACHE_DIR,
    delayMs = DEFAULT_DELAY_MS,
    retryCfg = DEFAULT_RETRY,
    fetchFn = globalThis.fetch,
    checkpointPath, ledger,
  } = options;

  // Checkpoint: skip if complete
  if (checkpointPath && ledger) {
    const existing = findCheckpoint(ledger, entityId);
    if (existing && (existing.status === 'COMPLETE' || existing.status === 'SKIPPED_CACHE_VALID')) {
      return { entityId, title, status: 'COMPLETE', article: null, redirectFrom: null, retrievedAt: existing.completedAt, metrics: null };
    }
    markInProgress(ledger, entityId, checkpointPath, (existing?.attemptCount ?? 0) + 1);
  }

  const state: WikipediaRetrievalState = { entityId, title, status: 'NOT_ATTEMPTED', article: null, redirectFrom: null, retrievedAt: null, metrics: null };

  if (!title) {
    state.status = 'ARTICLE_NOT_FOUND';
    if (checkpointPath && ledger) markFailure(ledger, entityId, checkpointPath, 'NO_TITLE', 'No Wikipedia title');
    return state;
  }

  try {
    // Step 1: Resolve title (redirects)
    await sleep(delayMs);
    const resolved = await resolveTitle(title, lang, retryCfg, fetchFn);
    if (!resolved) {
      state.status = 'ARTICLE_NOT_FOUND';
      if (checkpointPath && ledger) markFailure(ledger, entityId, checkpointPath, 'NOT_FOUND', `"${title}" not found`);
      return state;
    }
    const canonicalTitle = resolved.canonicalTitle;
    const pageId = resolved.pageId;
    const redirectFrom = resolved.redirectFrom;

    // Step 2: Check cache against canonical title
    const cached = readCache(cacheDir, canonicalTitle);
    if (cached && validCacheEntry(cached)) {
      state.status = 'ARTICLE_WITH_SECTION_BODY';
      state.article = cached.article;
      state.redirectFrom = redirectFrom ?? null;
      state.retrievedAt = cached.fetchedAt;
      state.metrics = cached.metrics;
      if (checkpointPath && ledger) markComplete(ledger, entityId, checkpointPath, String(cached.revisionId ?? ''), cachePath(cacheDir, canonicalTitle));
      return state;
    }

    // Step 3: Fetch revision
    await sleep(delayMs);
    const revisionId = await fetchRevisionId(canonicalTitle, lang, retryCfg, fetchFn);

    // Step 4: Fetch summary
    await sleep(delayMs);
    const summary = await fetchPageSummary(canonicalTitle, lang, retryCfg, fetchFn);

    // Step 5: Fetch full HTML
    await sleep(delayMs);
    const html = await fetchPageHtml(canonicalTitle, lang, retryCfg, fetchFn);

    // Step 6: Parse sections with cleanup, paragraphs, section roles
    let lead = '', leadParagraphs: WikipediaParagraph[] = [];
    let sections: WikipediaSection[] = [];
    let qualityData = { eligible: 0, clean: 0, repaired: 0, rejected: 0, failed: 0, beforeMatches: 0, afterMatches: 0, serializationResidueCountAfterRepair: 0, duplicateMetadataCountAfterRepair: 0, nonProseDetectedCount: 0 };
    if (html) {
      const parsed = parseSections(html, pageId);
      lead = parsed.lead;
      leadParagraphs = parsed.leadParagraphs;
      sections = parsed.sections;
      qualityData = parsed.quality;
    }

    // Step 7: Compute metrics with quality gate
    const metrics = computeMetrics(lead, leadParagraphs, sections, summary?.extract ?? null, qualityData);

    const article: WikipediaArticle = {
      schemaVersion: SCHEMA_VERSION,
      collectorVersion: COLLECTOR_VERSION,
      pageId,
      revisionId: revisionId ?? 0,
      title: canonicalTitle,
      canonicalUrl: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(canonicalTitle.replace(/ /g, '_'))}`,
      language: lang,
      lead,
      leadParagraphs,
      sections,
      summary: summary?.extract ?? null,
      entityIds: [entityId],
      fetchedAt: new Date().toISOString(),
      sourceMetadata: {
        haEntityId: entityId,
        requestedTitle: title,
        resolvedTitle: canonicalTitle,
        canonicalTitle,
        revisionId: revisionId ?? 0,
        pageId,
        ...(registryName !== undefined ? { registryName } : {}),
        ...(redirectFrom !== undefined ? { redirectFrom } : {}),
      },
      metrics,
      executionMetadata: {
        collectorVersion: COLLECTOR_VERSION,
        sourceFingerprint: createHash('sha256').update(__filename).digest('hex').slice(0, 12),
        runtimeEntry: __filename,
        executionMode: 'source',
        cacheMode: cached && validCacheEntry(cached) ? 'cache-hit' : 'fresh',
      },
    };

    // Step 8: Write cache
    writeCache(cacheDir, canonicalTitle, {
      schemaVersion: SCHEMA_VERSION,
      collectorVersion: COLLECTOR_VERSION,
      revisionId,
      fetchedAt: article.fetchedAt,
      article,
      metrics,
    });

    // Step 9: Determine status
    if (metrics.sectionBodyCharacterCount > 100 || metrics.leadCharacterCount > 50) {
      state.status = metrics.sectionBodyCharacterCount > 100 ? 'ARTICLE_WITH_SECTION_BODY' : 'ARTICLE_WITH_LEAD_TEXT';
    } else if (summary) {
      state.status = 'ARTICLE_SUMMARY_ONLY';
    } else {
      state.status = 'ARTICLE_NO_TEXT';
    }

    state.article = article;
    state.redirectFrom = redirectFrom ?? null;
    state.retrievedAt = article.fetchedAt;
    state.metrics = metrics;

    if (checkpointPath && ledger) {
      markComplete(ledger, entityId, checkpointPath, String(revisionId ?? ''), cachePath(cacheDir, canonicalTitle));
    }
  } catch (err) {
    state.status = 'ARTICLE_FETCH_ERROR';
    if (checkpointPath && ledger) {
      markFailure(ledger, entityId, checkpointPath, err instanceof Error ? err.name : 'UNKNOWN', err instanceof Error ? err.message : String(err));
    }
  }

  return state;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
03a_collect_wikipedia.ts — Wikipedia Source Collection (No.3a) v2

Rewritten in WO-SCRIPT-03: full body text, lead section, canonical hierarchy.

Usage:
  npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts --entity <id> --title <title>
  npx tsx scripts/history-pipeline/03a_collect_wikipedia.ts --registry [--dry-run]

Options:
  --entity <id>         HA entity ID
  --title <title>       Wikipedia article title
  --registry             Batch mode (reads data/entities.json)
  --cache-dir <path>    Cache directory (default: data/sources/wikipedia)
  --checkpoint <path>   Checkpoint path (default: data/checkpoint/…)
  --max-retries <n>     Max retries (default: 3)
  --request-delay <ms>  Delay between requests (default: 150)
  --dry-run             Mock fetch, no live API calls
  --verbose             Per-entity progress
  --help                Show this help
`);
}

function getOptArg(a: string[], f: string, d: string): string {
  const i = a.indexOf(f); return i >= 0 && i + 1 < a.length ? a[i + 1] : d;
}
function getOptInt(a: string[], f: string, d: number): number {
  const i = a.indexOf(f); if (i < 0 || i + 1 >= a.length) return d;
  const v = parseInt(a[i + 1], 10); return isNaN(v) ? d : v;
}

async function runBatch(args: string[], retryCfg: RetryConfig, cacheDir: string, dryRun: boolean): Promise<void> {
  const raw = getOptArg(args, '--registry', '');
  const registryPath = raw && !raw.startsWith('--') ? raw : 'data/entities.json';
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const lang = getOptArg(args, '--lang', 'en');
  const verbose = args.includes('--verbose');
  if (!existsSync(registryPath)) { console.error(`Registry not found: ${registryPath}`); return; }

  const registry = JSON.parse(readFileSync(registryPath, 'utf8')) as { entities: Array<{ entityId: string; name: string }> };
  const ledger = dryRun ? undefined : loadCheckpoint(checkpointPath, 'wikipedia');
  let fetched = 0, skipped = 0, failed = 0, notFound = 0;
  const t0 = Date.now();

  const fetchFn: FetchFn = dryRun ? async (url: string) => {
    const fakeTitle = url.includes('/page/summary/') ? decodeURIComponent(url.split('/').pop()!) : '';
    const fakeData = { extract: `Mock lead text for ${fakeTitle}. This is the first paragraph.` };
    const fakeHtml = `<html><body><h2 id="History">History</h2><p>Mock History body.</p><h2 id="Geography">Geography</h2><p>Mock Geography body.</p></body></html>`;
    if (url.includes('page/summary/')) return new Response(JSON.stringify(fakeData), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/page/html/')) return new Response(fakeHtml, { status: 200 });
    if (url.includes('w/api.php')) {
      if (url.includes('redirects=1')) return new Response(JSON.stringify({ query: { pages: [{ title: fakeTitle || 'Mock', pageid: 42 }] } }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (url.includes('prop=revisions')) return new Response(JSON.stringify({ query: { pages: [{ revisions: [{ revid: 999 }] }] } }), { status: 200, headers: { 'content-type': 'application/json' } });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('', { status: 404 });
  } : globalThis.fetch;

  let i = 0;
  for (const entity of registry.entities) {
    i++;
    const articleTitle = entity.name;
    const state = await collectWikipedia({
      entityId: entity.entityId, registryName: entity.name,
      title: articleTitle, lang, cacheDir, delayMs: retryCfg.requestDelayMs, retryCfg, fetchFn, checkpointPath, ledger,
    });
    if (state.status === 'ARTICLE_WITH_SECTION_BODY' || state.status === 'ARTICLE_WITH_LEAD_TEXT' || state.status === 'COMPLETE') fetched++;
    else if (state.status === 'ARTICLE_NOT_FOUND') notFound++;
    else if (state.status === 'ARTICLE_FETCH_ERROR') failed++;
    else skipped++;
    if (verbose || i % 100 === 0 || i === registry.entities.length) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.error(`[${(i/registry.entities.length*100).toFixed(1)}%] ${i}/${registry.entities.length} | fetched=${fetched} notFound=${notFound} failed=${failed} | ${elapsed}s | ${entity.entityId}: ${state.status}`);
    }
  }
  console.log(`Batch complete: ${fetched} fetched, ${notFound} not-found, ${failed} failed, ${skipped} skipped / ${registry.entities.length} total (${((Date.now()-t0)/1000).toFixed(1)}s)`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) { showHelp(); return; }
  const cacheDir = getOptArg(args, '--cache-dir', DEFAULT_CACHE_DIR);
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const maxRetries = getOptInt(args, '--max-retries', 3);
  const requestDelay = getOptInt(args, '--request-delay', DEFAULT_DELAY_MS);
  const dryRun = args.includes('--dry-run');
  const retryCfg: RetryConfig = { maxRetries, baseDelayMs: 1000, maxDelayMs: 30000, requestDelayMs: requestDelay };
  if (args.includes('--registry')) { await runBatch(args, retryCfg, cacheDir, dryRun); return; }
  const entityId = getOptArg(args, '--entity', '');
  const title = getOptArg(args, '--title', '');
  const lang = getOptArg(args, '--lang', 'en');
  if (!entityId || !title) { console.error('--entity and --title are required'); showHelp(); return; }
  const fetchFn: FetchFn = dryRun ? async (url: string) => {
    const fakeTitle = url.includes('/page/summary/') ? decodeURIComponent(url.split('/').pop()!) : 'Mock';
    const fakeData = { extract: `Mock lead for ${fakeTitle}. Paragraph one.` };
    const fakeHtml = `<body><h2 id="History">History</h2><p>Mock body for History.</p><h2 id="Geography">Geography</h2><p>Mock body for Geography.</p></body>`;
    if (url.includes('page/summary/')) return new Response(JSON.stringify(fakeData), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/page/html/')) return new Response(fakeHtml, { status: 200 });
    if (url.includes('w/api.php')) {
      if (url.includes('redirects=1')) return new Response(JSON.stringify({ query: { pages: [{ title: 'Mock', pageid: 42 }] } }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (url.includes('prop=revisions')) return new Response(JSON.stringify({ query: { pages: [{ revisions: [{ revid: 999 }] }] } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('', { status: 404 });
  } : globalThis.fetch;
  const ledger = dryRun ? undefined : loadCheckpoint(checkpointPath, 'wikipedia');
  const registryName = args.includes('--registry-name') ? getOptArg(args, '--registry-name', '') : undefined;
  const state = await collectWikipedia({
    entityId, registryName, title, lang, cacheDir, delayMs: requestDelay, retryCfg, fetchFn, checkpointPath, ledger,
  });

  // Build clear output
  const out: Record<string, unknown> = { entityId: state.entityId, status: state.status, source: dryRun ? 'DRY-RUN' : 'live' };
  if (state.status === 'COMPLETE') {
    out.message = 'Checkpoint hit — entity was already collected. To re-collect, delete checkpoint or use a different --checkpoint path.';
  }
  if (state.article) {
    out.canonicalTitle = state.article.title;
    out.redirectFrom = state.redirectFrom;
    out.pageId = state.article.pageId;
    out.revisionId = state.article.revisionId;
    out.collectorVersion = state.article.collectorVersion;
    out.executionMode = state.article.executionMetadata?.executionMode;
    out.cacheMode = state.article.executionMetadata?.cacheMode;
    if (state.metrics) {
      out.sections = state.metrics.sectionCount;
      out.bodyChars = state.metrics.sectionBodyCharacterCount;
      out.leadChars = state.metrics.leadCharacterCount;
      out.totalChars = state.metrics.totalTextCharacterCount;
    }
  } else {
    out.title = state.title;
    out.redirectFrom = state.redirectFrom;
  }
  console.log(JSON.stringify(out, null, 2));
}

await main();