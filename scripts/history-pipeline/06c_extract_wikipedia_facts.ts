/**
 * Project Alexandria — No.6c Extract Wikipedia Facts
 *
 * LLM-extraction orchestration script for Wikipedia articles.
 * Model-provider agnostic — designed so a local Qwen model can later be
 * plugged in without changing the pipeline structure.
 *
 * Input:
 *   - article (full WikipediaArticle with sections)
 *   - History section hierarchy
 *   - paragraphs (body text per section)
 *   - local context (entity ID, name, temporal range)
 *
 * Output schema:
 *   HistoricalFact / HistoricalEvent / HistoricalState / HistoricalProcess
 *
 * Every extracted item carries:
 *   - source passage ID(s)
 *   - article/section/subsection provenance
 *   - evidence text locator
 *   - entity
 *   - dates or temporal hints
 *   - extraction confidence
 *   - unresolved fields
 *
 * This script defines the orchestration and adapter interface only.
 * Do NOT execute extraction or call an LLM in this WO.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/06c_extract_wikipedia_facts.ts
 *     [--source-dir data/sources/wikipedia] [--entity <id>]
 *     [--output <path>] [--provider qwen|openai|anthropic] [--help]
 *
 * This WO authors the script only. Do NOT execute extraction.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  HistoricalFact,
  ExtractionConfidence,
  WikipediaArticle,
  WikipediaSection,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_SOURCE_DIR = 'data/sources/wikipedia';
const DEFAULT_OUTPUT = 'data/normalized/wikipedia-facts.json';

/**
 * Section titles that are likely to contain historical information.
 */
const HISTORICAL_SECTION_TAGS: Record<string, true> = {
  history: true,
  'early history': true,
  'ancient history': true,
  'medieval period': true,
  'middle ages': true,
  'early modern': true,
  'modern history': true,
  'contemporary': true,
  'prehistory': true,
  'origins': true,
  'establishment': true,
  'foundation': true,
  'formation': true,
  'unification': true,
  'independence': true,
  'colonial period': true,
  'pre-colonial': true,
  'post-colonial': true,
  'revolution': true,
  'war': true,
  'world war i': true,
  'world war ii': true,
  'cold war': true,
  'government': true,
  'politics': true,
  'administration': true,
  'territory': true,
  'geography': true,
  'demographics': true,
  'economy': true,
  'culture': true,
  'religion': true,
  'military': true,
  'foreign relations': true,
  'diplomacy': true,
  'timeline': true,
  'chronology': true,
};

// ---------------------------------------------------------------------------
// LLM Provider adapter interface
// ---------------------------------------------------------------------------

/**
 * Generic extraction request sent to an LLM provider.
 */
export interface ExtractionRequest {
  entityName: string;
  entityId: string;
  sectionTitle: string;
  sectionBody: string;
  articleTitle: string;
  /** Additional context for the extraction. */
  context: string;
  /** Temporal range hints, if available. */
  temporalHint: string | null;
}

/**
 * Generic extraction response from an LLM provider.
 */
export interface ExtractionResponse {
  facts: Array<{
    factType: HistoricalFact['factType'];
    property: string;
    value: string;
    temporalHint: string | null;
    validFrom: number | null;
    validTo: number | null;
    eventDate: number | null;
    confidence: ExtractionConfidence;
    evidenceText: string;
  }>;
}

/**
 * LLM provider adapter interface.
 * Implement this to plug in a specific model.
 */
export interface LlmExtractionAdapter {
  readonly name: string;
  extractFacts(request: ExtractionRequest): Promise<ExtractionResponse>;
}

// ---------------------------------------------------------------------------
// Built-in deterministic extractor (fallback when no LLM is available)
// ---------------------------------------------------------------------------

/**
 * Deterministic extraction from Wikipedia sections.
 * Uses regex-based pattern matching for dates and basic facts.
 * This is a fallback; the LLM path provides richer extraction.
 */
export function extractFactsDeterministic(
  article: WikipediaArticle,
  entityId: string,
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];

  for (const section of article.sections) {
    facts.push(...extractFromSection(section, article, entityId));
  }

  return facts;
}

const YEAR_PATTERN = /\b(\d{1,4})\s?(BCE?|CE|AD)?\b/g;

function extractFromSection(
  section: WikipediaSection,
  article: WikipediaArticle,
  entityId: string,
): HistoricalFact[] {
  const facts: HistoricalFact[] = [];

  if (!section.body) return facts;

  // Extract years from body
  const years: number[] = [];
  let yearMatch: RegExpExecArray | null;
  while ((yearMatch = YEAR_PATTERN.exec(section.body)) !== null) {
    const num = parseInt(yearMatch[1]!, 10);
    const era = yearMatch[2] ?? '';
    const year = era.toUpperCase().startsWith('BC')
      ? -num
      : num;
    years.push(year);
  }

  const uniqueYears = [...new Set(years)].sort((a, b) => a - b);
  const minYear = uniqueYears.length > 0 ? uniqueYears[0]! : null;
  const maxYear = uniqueYears.length > 0 ? uniqueYears[uniqueYears.length - 1]! : null;

  const isHistorical = HISTORICAL_SECTION_TAGS[section.title.toLowerCase()];

  // Create one fact per section
  const factId = `wiki:${article.pageId}:${section.anchor}`;
  const fact: HistoricalFact = {
    factId,
    factType: isHistorical ? 'HISTORICAL_PROCESS' : 'HISTORICAL_FACT',
    subjectEntityId: entityId,
    property: 'section_content',
    value: section.title,
    propertyId: null,
    sourcePassageIds: [`${article.pageId}#${section.anchor}`],
    articleTitle: article.title,
    sectionTitle: section.title,
    subsectionTitle: null,
    evidenceLocator: `wikipedia:${article.title}#${section.anchor}`,
    temporalHint: uniqueYears.length > 0
      ? `${minYear}–${maxYear}`
      : null,
    validFrom: minYear,
    validTo: maxYear,
    eventDate: null,
    temporalPrecision: uniqueYears.length > 0 ? 'INFERRED_FROM_CONTEXT' : 'UNKNOWN',
    temporalCertainty: 'AMBIGUOUS',
    temporalSource: 'wikipedia',
    extractionConfidence: isHistorical ? 'MEDIUM' : 'LOW',
    unresolvedFields: [],
    sourceStatementId: null,
    qualifiers: [],
    references: [],
    rank: 'normal',
    linkedEntityIds: [],
  };

  facts.push(fact);

  // Recurse into subsections
  for (const sub of section.subsections) {
    facts.push(...extractFromSection(sub, article, entityId));
  }

  return facts;
}

// ---------------------------------------------------------------------------
// LLM adapter registry
// ---------------------------------------------------------------------------

const adapters = new Map<string, LlmExtractionAdapter>();

/**
 * Register an LLM provider adapter.
 */
export function registerAdapter(adapter: LlmExtractionAdapter): void {
  adapters.set(adapter.name, adapter);
}

/**
 * Get a registered adapter by name.
 */
export function getAdapter(name: string): LlmExtractionAdapter | null {
  return adapters.get(name) ?? null;
}

// ---------------------------------------------------------------------------
// Main extraction orchestrator
// ---------------------------------------------------------------------------

export interface ExtractWikipediaOptions {
  article: WikipediaArticle;
  entityId: string;
  adapter?: LlmExtractionAdapter | null;
}

/**
 * Run Wikipedia fact extraction for one article.
 *
 * If an LLM adapter is provided, it is used for richer extraction.
 * Otherwise, falls back to the deterministic extractor.
 */
export async function extractWikipediaFacts(
  options: ExtractWikipediaOptions,
): Promise<HistoricalFact[]> {
  const { article, entityId, adapter } = options;

  if (adapter) {
    // LLM-based extraction
    const allFacts: HistoricalFact[] = [];

    for (const section of article.sections) {
      const request: ExtractionRequest = {
        entityName: article.title,
        entityId,
        sectionTitle: section.title,
        sectionBody: section.body,
        articleTitle: article.title,
        context: `Extract historical facts from the "${section.title}" section of the Wikipedia article "${article.title}".`,
        temporalHint: null,
      };

      try {
        const response = await adapter.extractFacts(request);
        for (const rf of response.facts) {
          allFacts.push({
            factId: `wiki:${article.pageId}:${section.anchor}:${allFacts.length}`,
            factType: rf.factType,
            subjectEntityId: entityId,
            property: rf.property,
            value: rf.value,
            propertyId: null,
            sourcePassageIds: [`${article.pageId}#${section.anchor}`],
            articleTitle: article.title,
            sectionTitle: section.title,
            subsectionTitle: null,
            evidenceLocator: `wikipedia:${article.title}#${section.anchor}`,
            temporalHint: rf.temporalHint,
            validFrom: rf.validFrom,
            validTo: rf.validTo,
            eventDate: rf.eventDate,
            temporalPrecision: rf.validFrom !== null || rf.validTo !== null
              ? 'APPROXIMATE'
              : 'UNKNOWN',
            temporalCertainty: 'PROBABLE',
            temporalSource: 'wikipedia',
            extractionConfidence: rf.confidence,
            unresolvedFields: [],
            sourceStatementId: null,
            qualifiers: [],
            references: [rf.evidenceText],
            rank: 'normal',
            linkedEntityIds: [],
          });
        }
      } catch {
        // Fall back to deterministic for this section on error
        allFacts.push(
          ...extractFromSection(section, article, entityId),
        );
      }
    }

    return allFacts;
  }

  // Deterministic fallback
  return extractFactsDeterministic(article, entityId);
}

/**
 * Batch extract Wikipedia facts for multiple articles.
 */
export async function extractAllWikipedia(
  sourceDir: string,
  entityIdMap: Map<string, string>,
  adapter?: LlmExtractionAdapter | null,
): Promise<HistoricalFact[]> {
  const allFacts: HistoricalFact[] = [];

  if (!existsSync(sourceDir)) return allFacts;

  const files = readdirSync(sourceDir).filter((f) => f.endsWith('.json'));

  for (const file of files) {
    try {
      const article = JSON.parse(
        readFileSync(join(sourceDir, file), 'utf8'),
      ) as WikipediaArticle;
      const entityId = article.entityIds[0] ?? entityIdMap.get(article.title) ?? article.title;
      allFacts.push(
        ...(await extractWikipediaFacts({ article, entityId, adapter })),
      );
    } catch {
      // Skip unparseable files
    }
  }

  return allFacts;
}

// ---------------------------------------------------------------------------
// CLI entry point / Production batch runner
// ---------------------------------------------------------------------------

import { resolve } from 'node:path';
import {
  parseArgs, enumerateSources, createCheckpoint, loadCheckpoint,
  saveCheckpoint, atomicAppendFacts, finalizeOutput,
  printProgress, printSummary,
  extractHaEntityIdFromWikipediaCache,
} from './runner-helpers';

function showHelp(): void {
  console.log(`
06c_extract_wikipedia_facts.ts — Extract Wikipedia Facts (No.6c)

LLM-extraction orchestration script for Wikipedia articles.
Model-provider agnostic; register adapters via registerAdapter().

Deterministic fallback (no LLM provider) processes section text with
year-expression detection and fact extraction.

Usage:
  npx tsx scripts/history-pipeline/06c_extract_wikipedia_facts.ts \\
    [--source-dir data/sources/wikipedia] [--output data/normalized/wikipedia-facts.json] \\
    [--checkpoint data/checkpoint/06c-wikipedia-extraction.json] \\
    [--resume] [--limit N] [--offset N] [--progress-every N] \\
    [--entity-map data/entities.json] [--dry-run] [--help]

Options:
  --source-dir <path>  Wikipedia source directory (default: data/sources/wikipedia)
  --output <path>      Output path (default: data/normalized/wikipedia-facts.json)
  --checkpoint <path>  Checkpoint path (default: data/checkpoint/06c-wikipedia-extraction.json)
  --resume             Resume from checkpoint, skip already-processed items
  --limit <N>          Process at most N articles
  --offset <N>         Skip first N articles
  --progress-every <N> Report every N articles (default: 100)
  --entity-map <path>  entities.json for title→HA entity mapping fallback
  --dry-run            Enumerate and validate inputs, make no changes
  --help               Show this help
`);
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv, {
    sourceDir: DEFAULT_SOURCE_DIR,
    output: DEFAULT_OUTPUT,
    checkpoint: 'data/checkpoint/06c-wikipedia-extraction.json',
  });

  if (opts.showHelp) { showHelp(); return; }

  // Validate source dir
  if (!existsSync(opts.sourceDir)) {
    console.error(`[06c] ERROR: source directory not found: ${opts.sourceDir}`);
    process.exit(1);
  }

  // Enumerate sources
  const sources = enumerateSources(opts.sourceDir);
  if (sources.length === 0) {
    console.error(`[06c] No source files found in ${opts.sourceDir}`);
    process.exit(0);
  }

  // Load entity map if provided
  let entityMap: Map<string, string> | undefined;
  if (opts.entityMap) {
    try {
      const reg = JSON.parse(readFileSync(resolve(opts.entityMap), 'utf8'));
      entityMap = new Map();
      const titleMapping: Map<string, string> = new Map();
      // Build a title→entityId map for fallback
      for (const e of reg.entities || []) {
        if (e.entityId) {
          // Store by entityId for lookup
        }
      }
    } catch {
      console.error(`[06c] WARNING: could not load entity map from ${opts.entityMap}`);
    }
  }

  // Apply offset/limit
  const offset = Math.min(opts.offset, sources.length);
  const limited = sources.slice(offset);
  if (opts.limit < Infinity) limited.length = Math.min(opts.limit, limited.length);

  // Dry run
  if (opts.dryRun) {
    console.log(`[06c] DRY RUN — ${sources.length} total source files, ${limited.length} in range`);
    console.log(`[06c] Output: ${opts.output}`);
    console.log(`[06c] Checkpoint: ${opts.checkpoint}`);
    console.log(`[06c] Resume: ${opts.resume}`);
    return;
  }

  // Checkpoint
  const tmpPath = opts.output + '.tmp';
  let cp = opts.resume
    ? loadCheckpoint(opts.checkpoint, '06c', opts.sourceDir, opts.output, sources)
    : null;

  if (cp) {
    console.error(`[06c] Resuming from checkpoint: ${cp.processed.length} already processed, ${cp.failed.length} failed`);
  } else {
    cp = createCheckpoint('06c', opts.sourceDir, opts.output, sources);
  }

  // Process loop
  const startTime = Date.now();
  let totalFactCount = cp.totalFacts;
  let qualityValidCount = 0;
  let qualityExceptionCount = 0;
  let zeroFactCount = 0;

  for (let i = 0; i < limited.length; i++) {
    const src = limited[i]!;
    const isProcessed = cp.processed.includes(src.key);
    const isFailed = cp.failed.includes(src.key);

    if (isProcessed && opts.resume) {
      if (i % opts.progressEvery === 0) {
        printProgress('06c', cp.processed.length, limited.length, totalFactCount, cp.failed.length, Date.now() - startTime);
      }
      continue;
    }

    if (isFailed && opts.resume) {
      cp.failed = cp.failed.filter(k => k !== src.key);
    }

    let facts: HistoricalFact[] = [];
    let isQualityException = false;
    try {
      const cache = JSON.parse(readFileSync(src.path, 'utf8'));
      const article: WikipediaArticle = (cache.article || cache) as WikipediaArticle;

      // Check quality flag
      isQualityException = article.metrics?.acceptancePassed === false;
      if (isQualityException) qualityExceptionCount++;
      else qualityValidCount++;

      const entityId = extractHaEntityIdFromWikipediaCache(cache);

      facts = extractFactsDeterministic(article, entityId);
    } catch {
      cp.failed.push(src.key);
      saveCheckpoint(opts.checkpoint, cp);
      continue;
    }

    // Write output
    atomicAppendFacts(tmpPath, facts);
    totalFactCount += facts.length;

    if (facts.length === 0) zeroFactCount++;

    // Update checkpoint
    cp.processed.push(src.key);
    cp.totalFacts = totalFactCount;
    saveCheckpoint(opts.checkpoint, cp);

    if ((i + 1) % opts.progressEvery === 0 || i === limited.length - 1) {
      printProgress('06c', cp.processed.length, limited.length, totalFactCount, cp.failed.length, Date.now() - startTime);
    }
  }

  // Finalize output
  if (totalFactCount > 0) {
    finalizeOutput(tmpPath, opts.output);
  }

  // Summary
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  printSummary('06c', {
    'Wikipedia files discovered': sources.length,
    'Articles processed': cp.processed.length,
    'Quality-valid articles': qualityValidCount,
    'Quality-exception articles': qualityExceptionCount,
    'Zero-fact articles': zeroFactCount,
    'Normalized facts': totalFactCount,
    'Failed articles': cp.failed.length || '0',
    'Output path': opts.output,
    'Checkpoint path': opts.checkpoint,
    'Elapsed time': `${elapsed}s`,
  });

  if (cp.failed.length > 0) {
    console.error(`[06c] FAILED articles: ${cp.failed.join(', ')}`);
    process.exit(1);
  }
}

const isDirectExecution = process.argv[1]?.includes('06c_extract_wikipedia_facts.ts');
if (isDirectExecution && !process.argv.includes('--help')) {
  main().catch(e => { console.error('[06c] FATAL:', e); process.exit(1); });
} else if (isDirectExecution && process.argv.includes('--help')) {
  showHelp();
}
