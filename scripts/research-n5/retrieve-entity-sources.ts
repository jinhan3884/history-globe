/**
 * WO-N5 — per-entity source corpus retrieval (resumable, checkpointed).
 *
 * For each entity this builds ONE shared source corpus file reused by every
 * Entity–Time context of that entity (WO-N5 Phase 3: "Reuse common source
 * snapshots ... A shared source corpus"). Streams:
 *
 *   WIKIPEDIA — the knowledge-mapped article title PLUS the conventional
 *     "History of <name>" companion article when it exists (WO-N5 §4).
 *     Full candidate-section bodies are stored (not just extracts).
 *
 *   WIKIDATA — the full claim set of the mapped QID via
 *     extractStatements() with no interval: every statement family, no PID
 *     whitelist (WO-N5 §3). External-id claims are counted and excluded.
 *
 * Ledger per stream uses the WO-N5 §6.2 enum. A source that was never
 * attempted stays NOT_ATTEMPTED — it is never disguised as "no relevant
 * facts". Output: data/research/n5/sources/<slug>.json
 *
 * Usage:
 *   npx tsx scripts/research-n5/retrieve-entity-sources.ts --entities france,spain
 *   npx tsx scripts/research-n5/retrieve-entity-sources.ts --limit 40 --offset 120
 *   npx tsx scripts/research-n5/retrieve-entity-sources.ts --all --limit 40
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchHistorySections, type HistorySection } from '../research-n3/retrieve-wikipedia-history';
import {
  extractStatements,
  loadWikidataEntity,
  type ExtractionStats,
  type WikidataStatementRow,
} from '../research-n3/wikidata-facts';

const SOURCES_DIR = 'data/research/n5/sources';

type StreamStatus =
  | 'NOT_ATTEMPTED'
  | 'FETCHED'
  | 'INSPECTED'
  | 'USED'
  | 'INSPECTED_NO_RELEVANT_FACTS'
  | 'UNAVAILABLE_AFTER_ATTEMPT'
  | 'AMBIGUOUS_MAPPING'
  | 'RETRIEVAL_FAILED'
  | 'INCOMPLETE_RETRIEVAL';

interface WikipediaArticle {
  title: string;
  sourceUrl: string;
  /** true = the mapped knowledge title; false = "History of <name>" companion. */
  primary: boolean;
  sections: HistorySection[];
  sectionsWithText: number;
  status: StreamStatus;
  reason: string | null;
}

interface SourceCorpus {
  version: 1;
  entityId: string;
  slug: string;
  entityName: string;
  wikidataId: string | null;
  matchStatus: string;
  retrievedAt: string;
  wikipedia: WikipediaArticle[];
  wikidata:
    | {
        qid: string;
        status: StreamStatus;
        reason: string | null;
        statements: WikidataStatementRow[];
        stats: ExtractionStats;
      }
    | { status: StreamStatus; reason: string; qid: null; statements: []; stats: null };
}

interface EntityRow {
  entityId: string;
  name: string;
  matchStatus: string;
  wikidataId?: string | null;
}

function slugOf(entityId: string): string {
  return entityId.replace(/^ha:polity:/, '');
}

async function retrieveWikipedia(
  primaryTitle: string | null,
  entityName: string,
  matchStatus: string,
): Promise<WikipediaArticle[]> {
  if (matchStatus === 'ambiguous' || !primaryTitle) {
    return [
      {
        title: primaryTitle ?? '',
        sourceUrl: '',
        primary: true,
        sections: [],
        sectionsWithText: 0,
        status: 'AMBIGUOUS_MAPPING',
        reason: !primaryTitle
          ? 'no Wikipedia title mapped in entities-knowledge.json'
          : `matchStatus ${matchStatus} requires mapping override before use`,
      },
    ];
  }
  const articles: WikipediaArticle[] = [];
  const base = `https://en.wikipedia.org/wiki/${encodeURIComponent(primaryTitle.replace(/ /g, '_'))}`;
  try {
    const sections = await fetchHistorySections(primaryTitle);
    articles.push({
      title: primaryTitle,
      sourceUrl: base,
      primary: true,
      sections,
      sectionsWithText: sections.filter((s) => s.text).length,
      status: sections.some((s) => s.text) ? 'FETCHED' : 'INSPECTED_NO_RELEVANT_FACTS',
      reason: sections.some((s) => s.text) ? null : 'no candidate History sections with body text',
    });
  } catch (err) {
    articles.push({
      title: primaryTitle,
      sourceUrl: base,
      primary: true,
      sections: [],
      sectionsWithText: 0,
      status: 'RETRIEVAL_FAILED',
      reason: err instanceof Error ? err.message : String(err),
    });
  }
  // "History of <name>" companion article (best-effort, independent stream).
  const historyTitle = `History of ${entityName}`;
  if (historyTitle !== primaryTitle) {
    try {
      const sections = await fetchHistorySections(historyTitle);
      articles.push({
        title: historyTitle,
        sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(historyTitle.replace(/ /g, '_'))}`,
        primary: false,
        sections,
        sectionsWithText: sections.filter((s) => s.text).length,
        status: sections.some((s) => s.text) ? 'FETCHED' : 'INSPECTED_NO_RELEVANT_FACTS',
        reason: sections.some((s) => s.text) ? null : 'no such History-of article or no sections',
      });
    } catch (err) {
      articles.push({
        title: historyTitle,
        sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(historyTitle.replace(/ /g, '_'))}`,
        primary: false,
        sections: [],
        sectionsWithText: 0,
        status: 'UNAVAILABLE_AFTER_ATTEMPT',
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return articles;
}

async function retrieveOne(entity: EntityRow, knowledge: Record<string, { wikipedia?: { title?: string } | null }>): Promise<SourceCorpus> {
  const slug = slugOf(entity.entityId);
  const primaryTitle = knowledge[entity.entityId]?.wikipedia?.title ?? null;
  const wikipedia = await retrieveWikipedia(primaryTitle, entity.name, entity.matchStatus);
  let wikidata: SourceCorpus['wikidata'];
  if (!entity.wikidataId) {
    wikidata = {
      status: entity.matchStatus === 'ambiguous' ? 'AMBIGUOUS_MAPPING' : 'UNAVAILABLE_AFTER_ATTEMPT',
      reason: entity.wikidataId === null ? 'no matched Wikidata QID' : 'no QID on registry row',
      qid: null,
      statements: [],
      stats: null,
    };
  } else {
    try {
      const doc = await loadWikidataEntity(entity.wikidataId);
      const extraction = extractStatements(doc, {
        subjectEntityId: entity.entityId,
        qid: entity.wikidataId,
        from: null,
        to: null,
      });
      wikidata = {
        qid: entity.wikidataId,
        status: extraction.rows.length > 0 ? 'FETCHED' : 'INSPECTED_NO_RELEVANT_FACTS',
        reason: extraction.rows.length > 0 ? null : 'item carries no value statements outside external ids',
        statements: extraction.rows,
        stats: extraction.stats,
      };
    } catch (err) {
      wikidata = {
        qid: entity.wikidataId,
        status: 'RETRIEVAL_FAILED',
        reason: err instanceof Error ? err.message : String(err),
        statements: [],
        stats: null,
      };
    }
  }
  return {
    version: 1,
    entityId: entity.entityId,
    slug,
    entityName: entity.name,
    wikidataId: entity.wikidataId ?? null,
    matchStatus: entity.matchStatus,
    retrievedAt: new Date().toISOString(),
    wikipedia,
    wikidata,
  };
}

function parseArgs(): { entities: string[] | null; limit: number; offset: number } {
  const argv = process.argv.slice(2);
  const get = (flag: string): string | null => {
    const i = argv.indexOf(flag);
    return i >= 0 ? (argv[i + 1] ?? null) : null;
  };
  const entArg = get('--entities');
  const all = argv.includes('--all');
  const limit = Number(get('--limit') ?? Number.MAX_SAFE_INTEGER);
  const offset = Number(get('--offset') ?? 0);
  return {
    entities: entArg ? entArg.split(',').map((s) => s.trim()) : all ? null : [],
    limit,
    offset,
  };
}

async function main(): Promise<void> {
  const { entities: entityFilter, limit, offset } = parseArgs();
  if (entityFilter !== null && entityFilter.length === 0) {
    console.error('pass --entities <slug,slug> or --all');
    process.exit(2);
  }
  const registry = JSON.parse(readFileSync('data/entities.json', 'utf8')) as { entities: EntityRow[] };
  const knowledge = JSON.parse(readFileSync('data/knowledge/entities-knowledge.json', 'utf8')) as {
    knowledge: Record<string, { wikipedia?: { title?: string } | null }>;
  };
  let targets = registry.entities;
  if (entityFilter !== null) {
    const wanted = new Set(entityFilter);
    targets = targets.filter((e) => wanted.has(slugOf(e.entityId)));
  }
  mkdirSync(SOURCES_DIR, { recursive: true });
  let done = 0;
  let skipped = 0;
  for (const entity of targets) {
    if (done >= limit) break;
    const slug = slugOf(entity.entityId);
    const outPath = join(SOURCES_DIR, `${slug}.json`);
    if (existsSync(outPath)) {
      skipped += 1;
      continue;
    }
    if (offset > 0 && skipped < offset) {
      skipped += 1;
      continue;
    }
    const corpus = await retrieveOne(entity, knowledge.knowledge ?? knowledge);
    writeFileSync(outPath, JSON.stringify(corpus, null, 1) + '\n');
    done += 1;
    const wikiStatus = corpus.wikipedia.map((a) => `${a.title}:${a.status}`).join(' | ');
    console.log(`[${done}] ${slug} — WIKIPEDIA ${wikiStatus} — WIKIDATA ${corpus.wikidata.status}`);
  }
  console.log(`retrieved ${done}, skipped(existing/offset) ${skipped}`);
}

void main();
