/**
 * Project Alexandria — No.16 Author Narrative
 *
 * Narrative authoring orchestrator for the historical-data pipeline.
 *
 * Input: structured interval package and verified reasoning records,
 * NOT the entire raw source corpus by default.
 *
 * Authoring structure:
 *   Observation → Change → Cause → Driver → coherent historical prose
 *
 * Requirements:
 *   - Provider/model agnostic
 *   - Local/cloud model adapter interface
 *   - Chunked authoring support
 *   - No fixed output word limit
 *   - No top-k fact deletion
 *   - Claim IDs attached to output sections
 *   - Source-bounded prompt construction
 *
 * Do NOT execute Narrative generation in this WO.
 *
 * Reuses:
 *   - scripts/build-narratives.ts (existing narrative build)
 *   - scripts/research-n4/union-authoring.ts (prompt building)
 *   - scripts/research-n5/process_six.py (N5 authoring pipeline)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/16_author_narrative.ts
 *     [--packages data/interval-packages] [--causes data/cause-research]
 *     [--output <dir>] [--provider qwen|openai] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  HistoricalIntervalPackage,
  NarrativeChunk,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_PACKAGES_DIR = 'data/interval-packages';
const DEFAULT_OUTPUT = 'data/narratives';

// ---------------------------------------------------------------------------
// LLM provider adapter interface
// ---------------------------------------------------------------------------

export interface NarrativeRequest {
  entityId: string;
  entityName: string;
  interval: { start: number; end: number };
  observations: string[];
  changes: string[];
  causes: string[];
  drivers: string[];
  facts: string[];
  claimIds: string[];
}

export interface NarrativeResponse {
  narrativeText: string;
  claimIdsUsed: string[];
}

export interface NarrativeAdapter {
  readonly name: string;
  generateNarrative(request: NarrativeRequest): Promise<NarrativeResponse>;
}

const adapters = new Map<string, NarrativeAdapter>();

export function registerNarrativeAdapter(adapter: NarrativeAdapter): void {
  adapters.set(adapter.name, adapter);
}

export function getNarrativeAdapter(name: string): NarrativeAdapter | null {
  return adapters.get(name) ?? null;
}

// ---------------------------------------------------------------------------
// Prompt builder
// ---------------------------------------------------------------------------

/**
 * Build a structured prompt for narrative authoring from the interval
 * package and reasoning records.
 */
export function buildNarrativeRequest(
  pkg: HistoricalIntervalPackage,
  causes: string[],
  drivers: string[],
): NarrativeRequest {
  // Collect all facts into structured groups
  const allFacts = [
    ...pkg.wikipediaFacts,
    ...pkg.wikidataFacts,
    ...pkg.ohmFacts,
    ...pkg.haKgFacts,
  ];

  const factStrings = allFacts.map(
    (f) => `[${f.factType}] ${f.property}: ${f.value} (${f.evidenceLocator ?? 'no source'})`,
  );

  const observationStrings = pkg.temporalAssignments.map(
    (a) => `Relationship ${a.temporalRelationship} (${a.assignmentConfidence}): fact ${a.factId}`,
  );

  const allClaimIds = allFacts
    .filter((f) => f.sourceStatementId)
    .map((f) => f.sourceStatementId!);

  return {
    entityId: pkg.entityId,
    entityName: pkg.entityId.replace('ha:polity:', ''),
    interval: { start: pkg.intervalStart, end: pkg.intervalEnd },
    observations: observationStrings,
    changes: [],
    causes,
    drivers,
    facts: factStrings,
    claimIds: allClaimIds,
  };
}

// ---------------------------------------------------------------------------
// Chunked authoring
// ---------------------------------------------------------------------------

/**
 * Split facts into chunks for authoring (avoid context window limits).
 */
export function chunkFacts(
  facts: string[],
  maxChunkSize: number = 50,
): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < facts.length; i += maxChunkSize) {
    chunks.push(facts.slice(i, i + maxChunkSize));
  }
  return chunks;
}

/**
 * Author narrative for one interval package.
 */
export async function authorNarrative(
  pkg: HistoricalIntervalPackage,
  causes: string[],
  drivers: string[],
  adapter: NarrativeAdapter | null,
): Promise<NarrativeChunk> {
  const request = buildNarrativeRequest(pkg, causes, drivers);

  let narrativeText: string | null = null;
  let authoringStatus: NarrativeChunk['authoringStatus'] = 'PENDING';

  if (adapter) {
    try {
      const response = await adapter.generateNarrative(request);
      narrativeText = response.narrativeText;
      authoringStatus = 'AUTHORED';
    } catch {
      authoringStatus = 'PENDING';
    }
  }

  return {
    chunkId: `${pkg.entityId}_${pkg.intervalStart}_${pkg.intervalEnd}`,
    entityId: pkg.entityId,
    intervalStart: pkg.intervalStart,
    intervalEnd: pkg.intervalEnd,
    observation: [],
    change: [],
    cause: [],
    driver: [],
    claimIds: request.claimIds,
    narrativeText,
    authoringStatus,
  };
}

/**
 * Author narratives for all interval packages.
 */
export async function authorAllNarratives(
  packagesDir: string,
  adapter: NarrativeAdapter | null,
): Promise<NarrativeChunk[]> {
  const chunks: NarrativeChunk[] = [];

  if (!existsSync(packagesDir)) return chunks;

  const files = readdirSync(packagesDir).filter(
    (f) => f.endsWith('.json') && f !== 'index.json',
  );

  for (const file of files) {
    try {
      const packages = JSON.parse(
        readFileSync(join(packagesDir, file), 'utf8'),
      ) as HistoricalIntervalPackage[];

      for (const pkg of packages) {
        chunks.push(await authorNarrative(pkg, [], [], adapter));
      }
    } catch {
      // Skip unparseable files
    }
  }

  return chunks;
}

/**
 * Write narrative chunks to disk.
 */
export function writeNarratives(
  chunks: NarrativeChunk[],
  outputDir: string = DEFAULT_OUTPUT,
): void {
  if (!existsSync(outputDir)) {
    const { mkdirSync } = require('node:fs');
    mkdirSync(outputDir, { recursive: true });
  }

  for (const chunk of chunks) {
    const slug = chunk.chunkId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = join(outputDir, `${slug}.json`);
    writeFileSync(path, JSON.stringify(chunk, null, 2));
  }

  writeFileSync(
    join(outputDir, 'index.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        totalChunks: chunks.length,
        byStatus: Object.fromEntries(
          ['PENDING', 'AUTHORED', 'VERIFIED', 'REJECTED'].map((s) => [
            s,
            chunks.filter((c) => c.authoringStatus === s).length,
          ]),
        ),
      },
      null,
      2,
    ),
  );
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
16_author_narrative.ts — Author Narrative (No.16)

Narrative authoring orchestrator. Provider/model agnostic.
Do NOT execute Narrative generation in this WO.

Reuses: scripts/build-narratives.ts, scripts/research-n4/union-authoring.ts

Usage (future):
  npx tsx scripts/history-pipeline/16_author_narrative.ts \\
    --packages data/interval-packages [--output data/narratives] [--provider qwen]

Options:
  --packages <dir>  Interval packages directory (default: data/interval-packages)
  --causes <dir>    Cause research directory (optional)
  --output <dir>    Output directory (default: data/narratives)
  --provider <name> LLM provider adapter name (optional, no generation without)
  --help            Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute narrative generation.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}