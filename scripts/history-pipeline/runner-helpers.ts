/**
 * Project Alexandria — No.15 Production Runner Helpers
 *
 * Shared utilities for 06a/06b/06c batch runners:
 *   - CLI parsing
 *   - deterministic file enumeration
 *   - checkpoint persistence + resume
 *   - atomic output
 *   - progress display
 *   - final summary
 *
 * Used by: 06a_normalize_wikidata.ts, 06b_normalize_ohm.ts, 06c_extract_wikipedia_facts.ts
 * This is runner infrastructure only — no normalization logic.
 */

import { existsSync, writeFileSync, readFileSync, renameSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { cwd } from 'node:process';

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

export interface RunnerOptions {
  sourceDir: string;
  output: string;
  checkpoint: string;
  resume: boolean;
  limit: number;
  offset: number;
  dryRun: boolean;
  progressEvery: number;
  entityMap?: string;
  showHelp: boolean;
}

export function parseArgs(argv: string[], defaults: {
  sourceDir: string;
  output: string;
  checkpoint: string;
  entityMap?: string;
}): RunnerOptions {
  const opts: RunnerOptions = {
    sourceDir: defaults.sourceDir,
    output: defaults.output,
    checkpoint: defaults.checkpoint,
    resume: false,
    limit: Infinity,
    offset: 0,
    dryRun: false,
    progressEvery: 100,
    showHelp: false,
    entityMap: defaults.entityMap,
  };

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i]!;
    switch (arg) {
      case '--help': opts.showHelp = true; break;
      case '--source-dir': opts.sourceDir = argv[++i]!; break;
      case '--output': opts.output = argv[++i]!; break;
      case '--checkpoint': opts.checkpoint = argv[++i]!; break;
      case '--resume': opts.resume = true; break;
      case '--limit': opts.limit = Number(argv[++i]) || Infinity; break;
      case '--offset': opts.offset = Number(argv[++i]) || 0; break;
      case '--dry-run': opts.dryRun = true; break;
      case '--progress-every': opts.progressEvery = Number(argv[++i]) || 100; break;
      case '--entity-map': opts.entityMap = argv[++i]!; break;
    }
  }

  return opts;
}

// ---------------------------------------------------------------------------
// Deterministic file enumeration
// ---------------------------------------------------------------------------

export interface SourceEntry {
  /** Absolute path */
  path: string;
  /** File basename (without extension) for sorting */
  key: string;
}

/**
 * Enumerate .json files in sourceDir, sorted deterministically by basename.
 * Skips non-.json files and common infrastructure patterns.
 */
export function enumerateSources(sourceDir: string): SourceEntry[] {
  if (!existsSync(sourceDir)) return [];

  const skipPatterns = [
    /^\./,            // dotfiles
    /-(checkpoint|tmp|bak|old)\.json$/,
    /^manifest\.json$/,
    /^summary\.json$/,
  ];

  const files = readdirSync(sourceDir)
    .filter(f => f.endsWith('.json'))
    .filter(f => !skipPatterns.some(p => p.test(f)))
    .sort(); // deterministic sort by name

  return files.map(f => ({
    path: join(sourceDir, f),
    key: basename(f, '.json'),
  }));
}

// ---------------------------------------------------------------------------
// Checkpoint
// ---------------------------------------------------------------------------

export interface CheckpointData {
  schemaVersion: number;
  script: string;
  runId: string;
  sourceDir: string;
  outputPath: string;
  /** Fingerprint: sorted join of all source basenames */
  inputFingerprint: string;
  processed: string[];   // source keys (basenames) completed
  failed: string[];      // source keys that failed
  /** Total normalized facts written so far */
  totalFacts: number;
  lastUpdated: string;   // ISO timestamp
}

const CHECKPOINT_SCHEMA_VERSION = 1;

export function createCheckpoint(
  script: string, sourceDir: string, outputPath: string, sources: SourceEntry[],
): CheckpointData {
  return {
    schemaVersion: CHECKPOINT_SCHEMA_VERSION,
    script,
    runId: `${script}-${Date.now()}`,
    sourceDir,
    outputPath,
    inputFingerprint: sources.map(s => s.key).join(','),
    processed: [],
    failed: [],
    totalFacts: 0,
    lastUpdated: new Date().toISOString(),
  };
}

export function loadCheckpoint(path: string, script: string, sourceDir: string, outputPath: string, sources: SourceEntry[]): CheckpointData | null {
  if (!existsSync(path)) return null;

  try {
    const cp = JSON.parse(readFileSync(path, 'utf8')) as CheckpointData;

    // Validate compatibility
    const errors: string[] = [];
    if (cp.schemaVersion !== CHECKPOINT_SCHEMA_VERSION) errors.push(`schemaVersion mismatch: ${cp.schemaVersion} !== ${CHECKPOINT_SCHEMA_VERSION}`);
    if (cp.script !== script) errors.push(`script mismatch: ${cp.script} !== ${script}`);
    if (cp.sourceDir !== sourceDir) errors.push(`sourceDir mismatch: ${cp.sourceDir} !== ${sourceDir}`);
    if (cp.outputPath !== outputPath) errors.push(`output mismatch: ${cp.outputPath} !== ${outputPath}`);

    const expectedFingerprint = sources.map(s => s.key).join(',');
    if (cp.inputFingerprint !== expectedFingerprint) {
      errors.push(`input fingerprint mismatch (source set has changed)`);
    }

    if (errors.length > 0) {
      console.error(`[checkpoint] REFUSED — incompatible checkpoint:`);
      for (const e of errors) console.error(`  ✗ ${e}`);
      console.error(`  Remove ${path} to force full rebuild.`);
      return null;
    }

    return cp;
  } catch {
    return null;
  }
}

export function saveCheckpoint(path: string, cp: CheckpointData): void {
  cp.lastUpdated = new Date().toISOString();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(cp, null, 2), 'utf8');
}

// ---------------------------------------------------------------------------
// Atomic output writer
// ---------------------------------------------------------------------------

/**
 * Append facts to output file with atomic finalization.
 * Writes to a .tmp file, then renames to final path.
 */
export function atomicAppendFacts(tmpPath: string, facts: unknown[]): void {
  if (facts.length === 0) return;
  const dir = dirname(tmpPath);
  mkdirSync(dir, { recursive: true });
  
  // Read existing temp content or start fresh
  let existing: unknown[] = [];
  if (existsSync(tmpPath)) {
    try {
      existing = JSON.parse(readFileSync(tmpPath, 'utf8'));
    } catch { /* corrupt tmp, start fresh */ }
  }
  
  existing.push(...facts);
  writeFileSync(tmpPath, JSON.stringify(existing, null, 2), 'utf8');
}

export function finalizeOutput(tmpPath: string, finalPath: string): void {
  const dir = dirname(finalPath);
  mkdirSync(dir, { recursive: true });
  
  if (existsSync(finalPath)) {
    // Merge existing temp with old final
    let existing: unknown[] = [];
    try {
      existing = JSON.parse(readFileSync(finalPath, 'utf8'));
    } catch { /* corrupt existing, overwrite */ }
    if (existsSync(tmpPath)) {
      const tmp = JSON.parse(readFileSync(tmpPath, 'utf8'));
      existing.push(...tmp);
    }
    writeFileSync(tmpPath, JSON.stringify(existing, null, 2), 'utf8');
  }
  
  if (existsSync(tmpPath)) {
    renameSync(tmpPath, finalPath);
  }
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export function printProgress(
  script: string,
  processed: number,
  total: number,
  facts: number,
  failed: number,
  elapsedMs: number,
  label?: string,
): void {
  const elapsed = (elapsedMs / 1000).toFixed(1);
  if (label) {
    console.error(`[${script}] ${label}`);
  } else {
    console.error(`[${script}] ${processed}/${total} | facts=${facts} | failed=${failed} | ${elapsed}s`);
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export function printSummary(
  script: string,
  stats: Record<string, number | string>,
): void {
  console.error(`\n[${script}] ==== SUMMARY ====`);
  for (const [key, val] of Object.entries(stats)) {
    console.error(`[${script}] ${key}: ${val}`);
  }
}

// ---------------------------------------------------------------------------
// HaEntityId extraction helpers
// ---------------------------------------------------------------------------

/**
 * Extract haEntityId from a Wikidata cache file.
 * Prefers structured metadata, then entityIds array, then entity-map fallback.
 */
export function extractHaEntityIdFromWikidataCache(
  cache: Record<string, unknown>,
  sourceKey: string,
  entityMap?: Map<string, string>,
): string | null {
  // Try structured haEntityId in snapshot (not typically stored in Wikidata cache)
  // Wikidata cache stores entityId inside sourceMetadata
  const article = cache as any;
  if (article.haEntityId) return article.haEntityId;
  if (article.sourceMetadata?.haEntityId) return article.sourceMetadata.haEntityId;
  
  // Fall back to QID-based entity map
  const qid = article.snapshot?.qid || article.qid;
  if (qid && entityMap?.has(qid)) return entityMap.get(qid)!;
  
  return null;
}

/**
 * Extract haEntityId from an OHM cache file.
 */
export function extractHaEntityIdFromOhmCache(
  cache: Record<string, unknown>,
): string | null {
  const c = cache as any;
  // The OHM queryId format is ha:entity:id:QID or ha:entity:id:name:slug
  // We can reconstruct haEntityId from the queryId if present
  if (c.haEntityId) return c.haEntityId;
  if (c.queryId) {
    const parts = c.queryId.split(':');
    if (parts.length >= 3) return `${parts[0]}:${parts[1]}:${parts[2]}`;
  }
  return c.entityId ?? null;
}

/**
 * Extract haEntityId from a Wikipedia cache file.
 */
export function extractHaEntityIdFromWikipediaCache(
  cache: Record<string, unknown>,
): string | null {
  const c = cache as any;
  const article = c.article || c;
  if (article.haEntityId) return article.haEntityId;
  if (article.entityIds?.length > 0) return article.entityIds[0]!;
  if (c.haEntityId) return c.haEntityId;
  if (c.sourceMetadata?.haEntityId) return c.sourceMetadata.haEntityId;
  return null;
}