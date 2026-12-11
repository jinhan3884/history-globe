/**
 * Project Alexandria — No.21 Incremental Update
 *
 * Avoid rebuilding the entire corpus when one source changes.
 *
 * Uses fingerprints/checksums and dependency invalidation.
 *
 * Dependency chain:
 *   raw source revision changed
 *     → affected normalized facts only
 *       → affected timeline only
 *         → affected interval packages only
 *           → affected union/reasoning only
 *             → affected narrative only
 *               → affected runtime index entries only
 *
 * Must support:
 *   - Wikipedia revision changes
 *   - Wikidata statement changes
 *   - OHM changes
 *   - HA KG changes
 *   - Entity mapping changes
 *   - Temporal-assignment changes
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/21_update_incremental.ts
 *     --check-fingerprints [--rebuild] [--status] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { DependencyNode, FingerprintRecord, InvalidationRecord } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_FINGERPRINT_PATH = 'data/pipeline-fingerprints.json';
const DEFAULT_INVALIDATION_PATH = 'data/pipeline-invalidation.json';
const DEFAULT_SOURCE_DIRS: Record<DependencyNode, string> = {
  raw_source: 'data/sources',
  normalized_fact: 'data/normalized',
  timeline: 'data/timelines',
  interval_package: 'data/interval-packages',
  union_reasoning: 'data/union',
  narrative: 'data/narratives',
  runtime_index: 'data/runtime-index.json',
};

// ---------------------------------------------------------------------------
// Fingerprint computation
// ---------------------------------------------------------------------------

/**
 * Compute a SHA-256 fingerprint for a file.
 */
export function fileFingerprint(filePath: string): string | null {
  if (!existsSync(filePath)) return null;
  return createHash('sha256')
    .update(readFileSync(filePath))
    .digest('hex');
}

/**
 * Compute a directory fingerprint by hashing all file fingerprints.
 */
export function directoryFingerprint(dirPath: string): string | null {
  if (!existsSync(dirPath)) return null;
  const { readdirSync } = require('node:fs');
  const files = readdirSync(dirPath)
    .filter((f: string) => f.endsWith('.json'))
    .sort();

  const hash = createHash('sha256');
  for (const file of files) {
    const fp = fileFingerprint(join(dirPath, file));
    if (fp) hash.update(fp);
  }
  return hash.digest('hex');
}

// ---------------------------------------------------------------------------
// Fingerprint registry
// ---------------------------------------------------------------------------

export interface FingerprintRegistry {
  version: number;
  generatedAt: string;
  fingerprints: FingerprintRecord[];
}

/**
 * Load the fingerprint registry.
 */
export function loadFingerprints(
  path: string = DEFAULT_FINGERPRINT_PATH,
): FingerprintRegistry {
  if (!existsSync(path)) {
    return {
      version: 1,
      generatedAt: new Date().toISOString(),
      fingerprints: [],
    };
  }
  return JSON.parse(readFileSync(path, 'utf8')) as FingerprintRegistry;
}

/**
 * Save the fingerprint registry.
 */
export function saveFingerprints(
  registry: FingerprintRegistry,
  path: string = DEFAULT_FINGERPRINT_PATH,
): void {
  registry.generatedAt = new Date().toISOString();
  writeFileSync(path, JSON.stringify(registry, null, 2));
}

/**
 * Update a specific fingerprint record.
 */
export function updateFingerprint(
  registry: FingerprintRegistry,
  nodeId: string,
  dependencyNode: DependencyNode,
  fingerprint: string,
): FingerprintRegistry {
  const existing = registry.fingerprints.findIndex(
    (f) => f.nodeId === nodeId && f.dependencyNode === dependencyNode,
  );

  const record: FingerprintRecord = {
    nodeId,
    dependencyNode,
    fingerprint,
    updatedAt: new Date().toISOString(),
  };

  if (existing >= 0) {
    registry.fingerprints[existing] = record;
  } else {
    registry.fingerprints.push(record);
  }

  return registry;
}

// ---------------------------------------------------------------------------
// Dependency graph
// ---------------------------------------------------------------------------

/**
 * Dependency chain definition: each node depends on the node before it.
 */
const DEPENDENCY_CHAIN: DependencyNode[] = [
  'raw_source',
  'normalized_fact',
  'timeline',
  'interval_package',
  'union_reasoning',
  'narrative',
  'runtime_index',
];

/**
 * Get downstream nodes that need rebuilding when a node changes.
 */
export function getDownstreamNodes(
  changedNode: DependencyNode,
): DependencyNode[] {
  const changedIndex = DEPENDENCY_CHAIN.indexOf(changedNode);
  if (changedIndex < 0) return [];
  return DEPENDENCY_CHAIN.slice(changedIndex + 1);
}

// ---------------------------------------------------------------------------
// Change detection
// ---------------------------------------------------------------------------

/**
 * Check for changed nodes by comparing current fingerprints against the
 * registry.
 */
export function detectChanges(
  sourceDirs: Partial<Record<DependencyNode, string>> = DEFAULT_SOURCE_DIRS,
): {
  changed: Array<{ nodeId: string; dependencyNode: DependencyNode; oldFingerprint: string | null; newFingerprint: string }>;
  registry: FingerprintRegistry;
} {
  const registry = loadFingerprints();
  const changed: Array<{
    nodeId: string;
    dependencyNode: DependencyNode;
    oldFingerprint: string | null;
    newFingerprint: string;
  }> = [];

  for (const [nodeType, dirPath] of Object.entries(sourceDirs)) {
    const depNode = nodeType as DependencyNode;
    let currentFingerprint: string | null = null;

    if (dirPath && existsSync(dirPath)) {
      if (dirPath.endsWith('.json')) {
        currentFingerprint = fileFingerprint(dirPath);
      } else {
        currentFingerprint = directoryFingerprint(dirPath);
      }
    }

    if (!currentFingerprint) continue;

    const existing = registry.fingerprints.find(
      (f) => f.dependencyNode === depNode && f.nodeId === depNode,
    );

    if (!existing || existing.fingerprint !== currentFingerprint) {
      changed.push({
        nodeId: depNode,
        dependencyNode: depNode,
        oldFingerprint: existing?.fingerprint ?? null,
        newFingerprint: currentFingerprint,
      });

      updateFingerprint(registry, depNode, depNode, currentFingerprint);
    }
  }

  return { changed, registry };
}

// ---------------------------------------------------------------------------
// Invalidation plan
// ---------------------------------------------------------------------------

/**
 * Build an invalidation plan from detected changes.
 */
export function buildInvalidationPlan(
  changes: Array<{
    nodeId: string;
    dependencyNode: DependencyNode;
    oldFingerprint: string | null;
    newFingerprint: string;
  }>,
): InvalidationRecord[] {
  const plan: InvalidationRecord[] = [];

  for (const change of changes) {
    const downstream = getDownstreamNodes(change.dependencyNode);

    plan.push({
      nodeId: change.nodeId,
      dependencyNode: change.dependencyNode,
      reason: change.oldFingerprint === null
        ? 'New node, no prior fingerprint'
        : `Fingerprint changed: ${change.oldFingerprint!.slice(0, 12)}… → ${change.newFingerprint.slice(0, 12)}…`,
      requiresRebuild: downstream,
    });
  }

  return plan;
}

// ---------------------------------------------------------------------------
// Pipeline status
// ---------------------------------------------------------------------------

export interface PipelineStatus {
  generatedAt: string;
  stages: Array<{
    dependencyNode: DependencyNode;
    fingerprinted: boolean;
    sourceDir: string | undefined;
    exists: boolean;
  }>;
  changes: number;
  invalidationCount: number;
}

/**
 * Show the current pipeline status.
 */
export function showPipelineStatus(
  sourceDirs: Partial<Record<DependencyNode, string>> = DEFAULT_SOURCE_DIRS,
): PipelineStatus {
  const registry = loadFingerprints();

  const stages: PipelineStatus['stages'] = DEPENDENCY_CHAIN.map((dep) => {
    const dir = sourceDirs[dep];
    const exists = dir ? existsSync(dir) : false;
    const fingerprinted = registry.fingerprints.some(
      (f) => f.dependencyNode === dep,
    );
    return { dependencyNode: dep, fingerprinted, sourceDir: dir, exists };
  });

  const { changed } = detectChanges(sourceDirs);
  const plan = buildInvalidationPlan(changed);

  return {
    generatedAt: new Date().toISOString(),
    stages,
    changes: changed.length,
    invalidationCount: plan.length,
  };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
21_update_incremental.ts — Incremental Update (No.21)

Avoid full rebuild when one source changes.
Uses fingerprints/checksums and dependency invalidation.

Usage (future):
  npx tsx scripts/history-pipeline/21_update_incremental.ts --status
  npx tsx scripts/history-pipeline/21_update_incremental.ts --check-fingerprints
  npx tsx scripts/history-pipeline/21_update_incremental.ts --rebuild

Options:
  --status              Show pipeline stage status
  --check-fingerprints  Check for changed fingerprints
  --rebuild             Rebuild invalidated stages (future execution)
  --help                Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

const flag = process.argv[2] ?? '--help';
if (flag === '--status') {
  const status = showPipelineStatus();
  console.log(JSON.stringify(status, null, 2));
} else if (flag === '--check-fingerprints') {
  const { changed, registry } = detectChanges();
  if (changed.length === 0) {
    console.log('No changes detected. All fingerprints match.');
  } else {
    console.log(`Detected ${changed.length} change(s):`);
    for (const c of changed) {
      console.log(`  ${c.dependencyNode}: ${c.oldFingerprint?.slice(0, 12) ?? 'NEW'} → ${c.newFingerprint.slice(0, 12)}`);
    }
  }
  saveFingerprints(registry);
} else if (flag === '--help') {
  showHelp();
} else if (process.argv.length < 3) {
  showHelp();
}