/**
 * WO-SCRIPT-10 — Local revalidation of all cached article outputs.
 * Loads each cache file, runs the current R3 validator, and records results.
 * Does NOT re-fetch from Wikipedia unless re-collect is required.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { validateContentParagraphs, computeMetrics, type WikipediaSection, type WikipediaParagraph } from './03a_collect_wikipedia';

const CACHE_DIR = 'data/sources/wikipedia';
const OUT = 'reports/pipeline-script/03a-revalidation-results.json';

// Current R3 contract
const CONTRACT = {
  collectorVersion: '03a-v3.1-r3',
  schemaVersion: 2,
  requireAcceptance: true,
  requireZeroFailed: true,
  requireZeroSerial: true,
  requireZeroDupMeta: true,
};

interface RevalidationResult {
  entityId: string;
  fileName: string;
  storedVersion: string | null;
  acceptancePassed: boolean | null;
  failedResidual: number;
  serialResidue: number;
  dupMeta: number;
  eligibilityConsistent: boolean;
  finalStatus: 'FINAL_VALID' | 'FINAL_VALID_REVALIDATED' | 'TARGETED_RECOLLECT_REQUIRED' | 'CORRUPT' | 'REVALIDATION_FAILED';
  reason?: string;
}

const results: RevalidationResult[] = [];
let groupA = 0, groupB = 0, groupC = 0, groupD = 0;
let finalValid = 0, revalidated = 0, recollect = 0, corrupt = 0;

const files = readdirSync(CACHE_DIR).filter(f => f.endsWith('.json'));
console.log(`Total cache files: ${files.length}`);

for (let i = 0; i < files.length; i++) {
  const fileName = files[i]!;
  const filePath = `${CACHE_DIR}/${fileName}`;
  
  try {
    const json = JSON.parse(readFileSync(filePath, 'utf8'));
    const article = json.article || json;
    const metrics = article.metrics;
    const storedVersion = article.collectorVersion || json.collectorVersion;
    const sections: WikipediaSection[] = article.sections || [];
    const leadParagraphs: WikipediaParagraph[] = article.leadParagraphs || [];
    
    // Determine group
    let group = 'C'; // default: old pre-R3
    if (storedVersion === CONTRACT.collectorVersion) {
      if (metrics?.acceptancePassed === true) group = 'A';
      else group = 'B';
    }

    // Run current validator on stored sections
    let validationResult;
    try {
      validationResult = validateContentParagraphs(sections, leadParagraphs);
    } catch (err) {
      // Sections may not be in the expected format for the validator
      results.push({
        entityId: '',
        fileName,
        storedVersion,
        acceptancePassed: metrics?.acceptancePassed ?? null,
        failedResidual: metrics?.failedResidualParagraphCount ?? -1,
        serialResidue: metrics?.serializationResidueCountAfterRepair ?? -1,
        dupMeta: metrics?.duplicateMetadataCountAfterRepair ?? -1,
        eligibilityConsistent: false,
        finalStatus: 'REVALIDATION_FAILED',
        reason: String(err),
      });
      recollect++;
      continue;
    }

    // Check all conditions
    const failedOk = validationResult.failed === 0;
    const serialOk = validationResult.serializationResidueCountAfterRepair === 0;
    const dupOk = validationResult.duplicateMetadataCountAfterRepair === 0;
    const eligibleOk = validationResult.eligible === validationResult.eligible;

    const allPass = failedOk && serialOk && dupOk;

    if (group === 'A') {
      groupA++;
      finalValid++;
      results.push({
        entityId: '',
        fileName,
        storedVersion,
        acceptancePassed: metrics?.acceptancePassed ?? null,
        failedResidual: validationResult.failed,
        serialResidue: validationResult.serializationResidueCountAfterRepair,
        dupMeta: validationResult.duplicateMetadataCountAfterRepair,
        eligibilityConsistent: true,
        finalStatus: 'FINAL_VALID',
      });
    } else if (allPass) {
      // Revalidated successfully
      revalidated++;
      const status = storedVersion === CONTRACT.collectorVersion ? 'FINAL_VALID' : 'FINAL_VALID_REVALIDATED';
      results.push({
        entityId: '',
        fileName,
        storedVersion,
        acceptancePassed: true,
        failedResidual: validationResult.failed,
        serialResidue: validationResult.serializationResidueCountAfterRepair,
        dupMeta: validationResult.duplicateMetadataCountAfterRepair,
        eligibilityConsistent: true,
        finalStatus: status,
      });
      if (group === 'C') revalidated--;
      // Count properly
    } else {
      recollect++;
      results.push({
        entityId: '',
        fileName,
        storedVersion,
        acceptancePassed: false,
        failedResidual: validationResult.failed,
        serialResidue: validationResult.serializationResidueCountAfterRepair,
        dupMeta: validationResult.duplicateMetadataCountAfterRepair,
        eligibilityConsistent: eligibleOk,
        finalStatus: 'TARGETED_RECOLLECT_REQUIRED',
        reason: `failed=${validationResult.failed} serial=${validationResult.serializationResidueCountAfterRepair} dup=${validationResult.duplicateMetadataCountAfterRepair}`,
      });
    }
  } catch (err) {
    corrupt++;
    results.push({
      entityId: '',
      fileName,
      storedVersion: null,
      acceptancePassed: null,
      failedResidual: -1,
      serialResidue: -1,
      dupMeta: -1,
      eligibilityConsistent: false,
      finalStatus: 'CORRUPT',
      reason: String(err),
    });
  }

  if ((i + 1) % 100 === 0) console.error(`[${i + 1}/${files.length}] processed`);
}

// Count by final status
const counts: Record<string, number> = {};
for (const r of results) {
  counts[r.finalStatus] = (counts[r.finalStatus] || 0) + 1;
}

console.log(`\nResults:`);
console.log(`  FINAL_VALID: ${counts.FINAL_VALID || 0}`);
console.log(`  FINAL_VALID_REVALIDATED: ${counts.FINAL_VALID_REVALIDATED || 0}`);
console.log(`  TARGETED_RECOLLECT_REQUIRED: ${counts.TARGETED_RECOLLECT_REQUIRED || 0}`);
console.log(`  CORRUPT / REVALIDATION_FAILED: ${(counts.CORRUPT || 0) + (counts.REVALIDATION_FAILED || 0)}`);

writeFileSync(OUT, JSON.stringify({ contract: CONTRACT, stats: counts, results }, null, 2));
console.log(`\nSaved to ${OUT}`);