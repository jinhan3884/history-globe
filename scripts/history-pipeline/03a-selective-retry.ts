/**
 * WO-SCRIPT-09 — Selective retry for QID-based NOT_FOUND entities.
 * Reads 03a-selective-retry-manifest.json, resolves QIDs to Wikipedia titles
 * via Wikidata sitelinks, and retries the collection.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { collectWikipedia } from './collection-helpers'; // typed path reference
// Actually import from 03a
import { collectWikipedia, type FetchFn } from './03a_collect_wikipedia';
import { DEFAULT_RETRY } from './collection-helpers';

const MANIFEST_PATH = 'reports/pipeline-script/03a-selective-retry-manifest.json';
const RESULTS_PATH = 'reports/pipeline-script/03a-selective-retry-results.json';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const UA = 'HistoryAtlas/1.0 (research pipeline; https://historyatlas.net)';

interface RetryEntry {
  haEntityId: string;
  registryName: string;
  qid: string;
  previousStatus: string;
  retryReason: string;
  resolutionMethod: string;
}

interface RetryResult {
  haEntityId: string;
  registryName: string;
  qid: string;
  resolvedTitle: string | null;
  beforeStatus: string;
  afterStatus: string;
  acceptancePassed: boolean | null;
  error: string | null;
}

async function resolveQidToTitle(qid: string): Promise<string | null> {
  try {
    const url = `${WIKIDATA_API}?action=wbgetentities&ids=${qid}&props=sitelinks&format=json`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) return null;
    const data = await res.json() as { entities?: Record<string, { sitelinks?: Record<string, { title?: string }> }> };
    const entity = data.entities?.[qid];
    if (!entity?.sitelinks) return null;
    const enwiki = entity.sitelinks.enwiki || entity.sitelinks['enwiki'] || entity.sitelinks['en'];
    if (!enwiki?.title) return null;
    return enwiki.title;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  if (!existsSync(MANIFEST_PATH)) {
    console.error('Manifest not found. Run Phase F first.');
    return;
  }

  const manifest: RetryEntry[] = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  console.log(`Retrying ${manifest.length} entities via QID resolution...`);

  const results: RetryResult[] = [];
  let resolved = 0, failed = 0, fetched = 0;

  for (let i = 0; i < manifest.length; i++) {
    const entry = manifest[i]!;
    const qid = entry.qid;
    const retryCfg = { ...DEFAULT_RETRY, maxRetries: 3, baseDelayMs: 1000, maxDelayMs: 10000, requestDelayMs: 500 };

    // Resolve QID to Wikipedia title
    const title = await resolveQidToTitle(qid);
    if (!title) {
      results.push({
        haEntityId: entry.haEntityId,
        registryName: entry.registryName,
        qid,
        resolvedTitle: null,
        beforeStatus: 'NOT_FOUND',
        afterStatus: 'NO_ENWIKI_SITELINK',
        acceptancePassed: null,
        error: 'No English Wikipedia sitelink found in Wikidata',
      });
      failed++;
      continue;
    }

    resolved++;

    // Retry collection with resolved title
    try {
      const state = await collectWikipedia({
        entityId: entry.haEntityId,
        registryName: entry.registryName,
        title,
        retryCfg,
      });

      results.push({
        haEntityId: entry.haEntityId,
        registryName: entry.registryName,
        qid,
        resolvedTitle: title,
        beforeStatus: 'NOT_FOUND',
        afterStatus: state.status,
        acceptancePassed: state.metrics?.acceptancePassed ?? null,
        error: state.status === 'ARTICLE_FETCH_ERROR' ? 'fetch error' : null,
      });

      if (state.status === 'ARTICLE_WITH_SECTION_BODY' || state.status === 'ARTICLE_SUMMARY_ONLY') {
        fetched++;
        console.error(`[${i + 1}/${manifest.length}] ✅ ${entry.registryName} → '${title}': ${state.status}`);
      } else {
        console.error(`[${i + 1}/${manifest.length}] ⚠️ ${entry.registryName} → '${title}': ${state.status}`);
      }
    } catch (err) {
      results.push({
        haEntityId: entry.haEntityId,
        registryName: entry.registryName,
        qid,
        resolvedTitle: title,
        beforeStatus: 'NOT_FOUND',
        afterStatus: 'RETRY_ERROR',
        acceptancePassed: null,
        error: err instanceof Error ? err.message : String(err),
      });
      console.error(`[${i + 1}/${manifest.length}] ❌ ${entry.registryName}: ${err}`);
    }

    // Delay between retries
    await new Promise(r => setTimeout(r, 500));
  }

  // Save results
  writeFileSync(RESULTS_PATH, JSON.stringify({ results, stats: { total: manifest.length, resolved, fetched, failed } }, null, 2));
  console.log(`\nDone: ${fetched} fetched, ${resolved} resolved, ${failed} failed / ${manifest.length}`);
}

main();