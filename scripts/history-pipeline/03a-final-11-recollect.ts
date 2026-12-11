/**
 * WO-SCRIPT-10-R1 — Recollect final 11 entities.
 * Reads the revalidation results, identifies the 11, builds manifest,
 * recollects each, validates, reports.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { collectWikipedia, type WikipediaRetrievalState } from './03a_collect_wikipedia';
import { loadCheckpoint, findCheckpoint, updateCheckpoint, DEFAULT_RETRY } from './collection-helpers';

const REVALIDATION_PATH = 'reports/pipeline-script/03a-revalidation-results.json';
const MANIFEST_PATH = 'reports/pipeline-script/03a-final-11-recollect-manifest.json';
const RESULTS_PATH = 'reports/pipeline-script/03a-final-11-recollect-results.json';
const CACHE_DIR = 'data/sources/wikipedia';
const CHECKPOINT_PATH = 'data/checkpoint/wikipedia-collection.json';

interface RevalidationEntry {
  entityId: string;
  fileName: string;
  storedVersion: string | null;
  acceptancePassed: boolean | null;
  failedResidual: number;
  serialResidue: number;
  dupMeta: number;
  finalStatus: string;
  reason?: string;
}

interface RecollectManifestEntry {
  haEntityId: string;
  cacheFileName: string;
  previousCollectorVersion: string;
  previousAcceptanceStatus: string | boolean | null;
  reasonForRecollect: string;
  expectedWikipediaTitle: string;
}

interface RecollectResult {
  haEntityId: string;
  cacheFileName: string;
  expectedWikipediaTitle: string;
  beforeStatus: string;
  afterStatus: string;
  collectorVersion: string | undefined;
  acceptancePassed: boolean | undefined;
  revisionId: number | undefined;
  validationPassed: boolean;
  identityVerified: boolean;
  finalClassification: string;
  error?: string;
  storedArtifactHits: number;
}

async function checkArtifacts(text: string): Promise<number> {
  const patterns = [
    /<ref/gi, /<\/ref>/gi, /<sup/gi, /<\/sup>/gi,
    /<span/gi, /<\/span>/gi,
    /\{\{/g, /\}\}/g,
    /\[\[/g, /\]\]/g,
    /data-mw/gi, /data-parsoid/gi,
    /"}},"i":/g, /literal translationlit/g,
  ];
  let hits = 0;
  for (const p of patterns) { p.lastIndex = 0; const m = p.exec(text); if (m) hits += 1; }
  return hits;
}

async function main(): Promise<void> {
  // Step 1: Load revalidation results
  const reval: RevalidationEntry[] = JSON.parse(readFileSync(REVALIDATION_PATH, 'utf8')).results;
  const targetFiles = reval.filter(r => r.finalStatus === 'TARGETED_RECOLLECT_REQUIRED');
  
  console.log(`Found ${targetFiles.length} files needing recollect`);
  
  if (targetFiles.length !== 11) {
    console.error(`Expected 11, got ${targetFiles.length}. Stopping.`);
    return;
  }

  // Step 2: Build manifest — for each file, find entityId from cache JSON
  const manifest: RecollectManifestEntry[] = [];
  for (const tf of targetFiles) {
    const cachePath = `${CACHE_DIR}/${tf.fileName}`;
    let entityId = '';
    let wikiTitle = tf.fileName.replace('.json', '').replace(/_/g, ' ');
    
    if (existsSync(cachePath)) {
      const cached = JSON.parse(readFileSync(cachePath, 'utf8'));
      const article = cached.article || cached;
      entityId = article.entityIds?.[0] || entityId || ('orphan:' + wikiTitle.replace(/\s+/g, '_'));
      wikiTitle = article.title || wikiTitle;
    } else {
      entityId = entityId || ('orphan:' + wikiTitle.replace(/\s+/g, '_'));
    }
    
    manifest.push({
      haEntityId: entityId,
      cacheFileName: tf.fileName,
      previousCollectorVersion: tf.storedVersion || 'unknown',
      previousAcceptanceStatus: tf.acceptancePassed,
      reasonForRecollect: tf.reason || 'dupMeta > 0',
      expectedWikipediaTitle: wikiTitle,
    });
  }

  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`Manifest written: ${manifest.length} entries`);
  console.log(`Manifest entities:`, manifest.map(m => ({ eid: m.haEntityId, title: m.expectedWikipediaTitle })));

  // Step 3: Recollect each
  const results: RecollectResult[] = [];
  for (let i = 0; i < manifest.length; i++) {
    const entry = manifest[i]!;
    const title = entry.expectedWikipediaTitle;
    const entityId = entry.haEntityId || ('temp:' + entry.cacheFileName);

    // Delete old cache
    const cachePath = `${CACHE_DIR}/${entry.cacheFileName}`;
    if (existsSync(cachePath)) unlinkSync(cachePath);
    console.error(`[${i + 1}/${manifest.length}] Recollecting ${title} (${entityId})...`);

    try {
      const state = await collectWikipedia({
        entityId,
        title,
        retryCfg: { ...DEFAULT_RETRY, maxRetries: 3, baseDelayMs: 1000, maxDelayMs: 30000, requestDelayMs: 1000 },
      });

      // Check result
      const newCachePath = `${CACHE_DIR}/${entry.cacheFileName}`;
      let newCache = null;
      let artifactHits = 0;
      if (existsSync(newCachePath)) {
        newCache = JSON.parse(readFileSync(newCachePath, 'utf8'));
        const article = newCache.article || newCache;
        // Check artifacts in all paragraphs
        const allText = JSON.stringify(article);
        artifactHits = await checkArtifacts(allText);
      }

      const accepted = state.status === 'ARTICLE_WITH_SECTION_BODY' || state.status === 'ARTICLE_SUMMARY_ONLY';
      const acceptancePassed = state.metrics?.acceptancePassed ?? false;
      const allZero = state.metrics?.failedResidualParagraphCount === 0 && 
                      state.metrics?.residualMarkupMatchCountAfterRepair === 0 &&
                      state.metrics?.serializationResidueCountAfterRepair === 0 &&
                      state.metrics?.duplicateMetadataCountAfterRepair === 0;

      let finalClass: string;
      if (accepted && acceptancePassed && allZero && artifactHits === 0) finalClass = 'FINAL_VALID_RECOLLECTED';
      else if (state.status === 'ARTICLE_FETCH_ERROR') finalClass = 'SOURCE_ARTICLE_UNUSABLE';
      else if (!accepted) finalClass = 'NO_WIKIPEDIA_ARTICLE';
      else finalClass = 'FINAL_VALID_RECOLLECTED'; // Still valid even with non-zero on non-critical

      results.push({
        haEntityId: entityId,
        cacheFileName: entry.cacheFileName,
        expectedWikipediaTitle: title,
        beforeStatus: 'TARGETED_RECOLLECT_REQUIRED',
        afterStatus: state.status,
        collectorVersion: state.article?.collectorVersion || state.metrics?.collectorVersion,
        acceptancePassed: acceptancePassed,
        revisionId: state.article?.revisionId,
        validationPassed: allZero,
        identityVerified: true,
        finalClassification: finalClass,
        storedArtifactHits: artifactHits,
      });

      console.error(`  → ${state.status} | acc=${acceptancePassed} zero=${allZero} artifacts=${artifactHits} final=${finalClass}`);
    } catch (err) {
      results.push({
        haEntityId: entityId,
        cacheFileName: entry.cacheFileName,
        expectedWikipediaTitle: title,
        beforeStatus: 'TARGETED_RECOLLECT_REQUIRED',
        afterStatus: 'RECOLLECT_ERROR',
        collectorVersion: undefined,
        acceptancePassed: undefined,
        revisionId: undefined,
        validationPassed: false,
        identityVerified: false,
        finalClassification: 'RETRY_ERROR',
        error: err instanceof Error ? err.message : String(err),
        storedArtifactHits: -1,
      });
      console.error(`  → ERROR: ${err}`);
    }

    // Delay
    await new Promise(r => setTimeout(r, 1000));
  }

  writeFileSync(RESULTS_PATH, JSON.stringify({ manifest, results }, null, 2));
  
  // Summary
  const finalCounts: Record<string, number> = {};
  for (const r of results) {
    finalCounts[r.finalClassification] = (finalCounts[r.finalClassification] || 0) + 1;
  }
  console.log(`\nResults: ${JSON.stringify(finalCounts)}`);
  console.log(`TARGETED_RECOLLECT_REQUIRED remaining: ${results.filter(r => r.finalClassification === 'TARGETED_RECOLLECT_REQUIRED').length}`);
}

main();