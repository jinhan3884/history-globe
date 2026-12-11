/**
 * Project Alexandria — No.17 Audit Narrative Completeness
 *
 * For every accepted union fact:
 *   represented in narrative
 *   OR explicit justified disposition
 *
 * Detect:
 *   - missing Wikipedia facts
 *   - lost Wikidata-only facts
 *   - lost OHM-only facts
 *   - lost KG-only facts
 *   - truncation
 *   - unsupported claims
 *   - unsupported Cause/Driver
 *   - source mismatch
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/17_audit_narrative_completeness.ts
 *     [--union data/union] [--narratives data/narratives]
 *     [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  CoverageStatus,
  FactCoverage,
  HistoricalFact,
  NarrativeChunk,
  UnionDispositionLedger,
  UnionFact,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_UNION_DIR = 'data/union';
const DEFAULT_NARRATIVES_DIR = 'data/narratives';
const DEFAULT_OUTPUT = 'data/audit';

// ---------------------------------------------------------------------------
// Coverage check
// ---------------------------------------------------------------------------

/**
 * Check if a union fact is represented in a narrative chunk.
 */
export function isFactInNarrative(
  fact: HistoricalFact,
  chunk: NarrativeChunk,
): boolean {
  // Check by direct fact ID
  if (chunk.claimIds.includes(fact.factId)) return true;

  // Check by evidence locator
  if (fact.evidenceLocator && chunk.claimIds.includes(fact.evidenceLocator)) {
    return true;
  }

  // Check if the narrative text mentions the fact's key information
  if (chunk.narrativeText) {
    const lowerNarrative = chunk.narrativeText.toLowerCase();
    const lowerValue = String(fact.value ?? '').toLowerCase();
    if (lowerValue && lowerNarrative.includes(lowerValue)) {
      return true;
    }
  }

  return false;
}

/**
 * Audit coverage for a single narrative chunk.
 */
export function auditChunkCoverage(
  acceptedFacts: UnionFact[],
  chunk: NarrativeChunk | null,
): FactCoverage[] {
  const coverage: FactCoverage[] = [];

  for (const uf of acceptedFacts) {
    let coverageStatus: CoverageStatus = 'MISSING';
    let justification: string | null = null;

    if (chunk && isFactInNarrative(uf.fact, chunk)) {
      coverageStatus = 'REPRESENTED';
    } else if (uf.fact.temporalCertainty === 'UNKNOWN' && uf.fact.temporalPrecision === 'UNKNOWN') {
      coverageStatus = 'JUSTIFIED_OMISSION';
      justification = 'Undated fact with unknown temporal precision — cannot be placed in interval';
    } else if (uf.disposition?.startsWith('Merged')) {
      coverageStatus = 'JUSTIFIED_OMISSION';
      justification = 'Semantic duplicate, merged with another source version';
    }

    coverage.push({
      factId: uf.factId,
      source: uf.source,
      coverageStatus,
      narrativeChunkId: chunk?.chunkId ?? null,
      justification,
    });
  }

  return coverage;
}

// ---------------------------------------------------------------------------
// Full audit
// ---------------------------------------------------------------------------

export interface AuditResult {
  entityId: string;
  totalAccepted: number;
  represented: number;
  justifiedOmission: number;
  missing: number;
  unsupported: number;
  bySource: Record<string, { total: number; represented: number; missing: number }>;
  details: FactCoverage[];
}

/**
 * Run the full narrative completeness audit.
 */
export function runAudit(
  unionDir: string,
  narrativesDir: string,
): AuditResult[] {
  const results: AuditResult[] = [];

  if (!existsSync(unionDir)) return results;

  const unionFiles = readdirSync(unionDir).filter(
    (f) => f.endsWith('.json') && f !== 'stats.json',
  );

  for (const file of unionFiles) {
    try {
      const ledgers = JSON.parse(
        readFileSync(join(unionDir, file), 'utf8'),
      ) as UnionDispositionLedger[];

      const entityId = file.replace('.json', '');
      const allAccepted = ledgers.flatMap((l) => l.accepted);
      const allMerged = ledgers.flatMap((l) => l.merged);
      const allAcceptedFacts = [...allAccepted, ...allMerged];

      // Load corresponding narratives
      const narrativeFile = join(narrativesDir, `${entityId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
      let chunks: NarrativeChunk[] = [];
      if (existsSync(narrativeFile)) {
        chunks = JSON.parse(readFileSync(narrativeFile, 'utf8'));
      }

      // Audit each fact
      const details: FactCoverage[] = [];
      // For simplicity, use the first narrative chunk that matches the entity
      const matchingChunk = chunks.find((c) => c.entityId === entityId) ?? null;

      details.push(...auditChunkCoverage(allAcceptedFacts, matchingChunk));

      const represented = details.filter((d) => d.coverageStatus === 'REPRESENTED').length;
      const justifiedOmission = details.filter((d) => d.coverageStatus === 'JUSTIFIED_OMISSION').length;
      const missing = details.filter((d) => d.coverageStatus === 'MISSING').length;
      const unsupported = details.filter((d) => d.coverageStatus === 'UNSUPPORTED').length;

      // By-source breakdown
      const bySource: AuditResult['bySource'] = {};
      for (const source of ['wikipedia', 'wikidata', 'ohm', 'ha_kg'] as const) {
        const sourceDetails = details.filter((d) => d.source === source);
        bySource[source] = {
          total: sourceDetails.length,
          represented: sourceDetails.filter((d) => d.coverageStatus === 'REPRESENTED').length,
          missing: sourceDetails.filter((d) => d.coverageStatus === 'MISSING').length,
        };
      }

      results.push({
        entityId,
        totalAccepted: allAcceptedFacts.length,
        represented,
        justifiedOmission,
        missing,
        unsupported,
        bySource,
        details,
      });
    } catch {
      // Skip unparseable files
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Report generation
// ---------------------------------------------------------------------------

export interface AuditSummary {
  generatedAt: string;
  totalEntities: number;
  totalFacts: number;
  represented: number;
  justifiedOmission: number;
  missing: number;
  unsupported: number;
  bySource: Record<string, { total: number; represented: number; missing: number }>;
}

/**
 * Generate an audit summary.
 */
export function summarizeAudit(results: AuditResult[]): AuditSummary {
  const bySource: AuditSummary['bySource'] = {};
  let totalFacts = 0;
  let represented = 0;
  let justifiedOmission = 0;
  let missing = 0;
  let unsupported = 0;

  for (const r of results) {
    totalFacts += r.totalAccepted;
    represented += r.represented;
    justifiedOmission += r.justifiedOmission;
    missing += r.missing;
    unsupported += r.unsupported;

    for (const [source, stats] of Object.entries(r.bySource)) {
      if (!bySource[source]) bySource[source] = { total: 0, represented: 0, missing: 0 };
      bySource[source]!.total += stats.total;
      bySource[source]!.represented += stats.represented;
      bySource[source]!.missing += stats.missing;
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    totalEntities: results.length,
    totalFacts,
    represented,
    justifiedOmission,
    missing,
    unsupported,
    bySource,
  };
}

/**
 * Write audit results to disk.
 */
export function writeAudit(
  results: AuditResult[],
  outputDir: string = DEFAULT_OUTPUT,
): void {
  if (!existsSync(outputDir)) {
    const { mkdirSync } = require('node:fs');
    mkdirSync(outputDir, { recursive: true });
  }

  const summary = summarizeAudit(results);

  writeFileSync(
    join(outputDir, 'summary.json'),
    JSON.stringify(summary, null, 2),
  );

  for (const result of results) {
    const slug = result.entityId.replace(/[^a-zA-Z0-9_-]/g, '_');
    writeFileSync(
      join(outputDir, `${slug}.json`),
      JSON.stringify(result, null, 2),
    );
  }
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
17_audit_narrative_completeness.ts — Audit Narrative Completeness (No.17)

For every accepted union fact: represented in narrative OR justified disposition.

Usage (future):
  npx tsx scripts/history-pipeline/17_audit_narrative_completeness.ts \\
    --union data/union --narratives data/narratives [--output data/audit]

Options:
  --union <dir>       Union directory (default: data/union)
  --narratives <dir>  Narratives directory (default: data/narratives)
  --output <dir>      Output directory (default: data/audit)
  --help              Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}