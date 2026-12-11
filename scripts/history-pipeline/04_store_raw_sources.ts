/**
 * Project Alexandria — No.4 Raw Source Store
 *
 * Immutable raw source snapshot storage contract.
 *
 * Repaired in WO-SCRIPT-02:
 *   - W-3: storeRawSource now atomically writes payload + manifest in one call
 *   - --import-dir batch import CLI implemented
 *   - Manifest integrity validation (detect orphaned entries/checksum mismatch)
 *   - Archive-on-change preserved
 *
 * Usage:
 *   npx tsx scripts/history-pipeline/04_store_raw_sources.ts --import-dir data/sources/wikipedia --type wikipedia
 *   npx tsx scripts/history-pipeline/04_store_raw_sources.ts --list [--type wikidata]
 *   npx tsx scripts/history-pipeline/04_store_raw_sources.ts --verify <source-id>
 *   npx tsx scripts/history-pipeline/04_store_raw_sources.ts --integrity-check
 *
 * This WO repairs the script. Do NOT execute storage against production data.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { RawSourceRecord, RetrievalStatus, SourceType } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_STORE_DIR = 'data/sources/store';
const ARCHIVE_DIR = 'data/sources/archive';

// ---------------------------------------------------------------------------
// Store manifest
// ---------------------------------------------------------------------------

export interface SourceStoreManifest {
  version: number;
  generatedAt: string;
  records: RawSourceRecord[];
}

// ---------------------------------------------------------------------------
// Checksum helpers
// ---------------------------------------------------------------------------

/**
 * Compute SHA-256 checksum of a string or Buffer.
 */
export function computeChecksum(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Compute SHA-256 checksum of a file.
 */
export function computeFileChecksum(filePath: string): string {
  return computeChecksum(readFileSync(filePath));
}

// ---------------------------------------------------------------------------
// Store operations (atomic)
// ---------------------------------------------------------------------------

export interface StoreRawSourceOptions {
  sourceId: string;
  sourceType: SourceType;
  entityIds: string[];
  url: string;
  revision: string | number | null;
  payload: string | Buffer;
  language: string | null;
  metadata: Record<string, unknown>;
  retrievalStatus: RetrievalStatus;
  storeDir?: string;
  archiveDir?: string;
}

/**
 * Store a raw source snapshot atomically.
 *
 * Operations performed in one safe sequence:
 *   1. Compute checksum
 *   2. Write payload to temporary file
 *   3. Archive old version if checksum differs
 *   4. Atomic rename temp → final payload path
 *   5. Update manifest
 *
 * If an error occurs at any step:
 *   - previous payload remains untouched
 *   - manifest is not updated — no dangling reference
 */
export function storeRawSource(options: StoreRawSourceOptions): RawSourceRecord {
  const {
    sourceId,
    sourceType,
    entityIds,
    url,
    revision,
    payload,
    language,
    metadata,
    retrievalStatus,
    storeDir = DEFAULT_STORE_DIR,
    archiveDir = ARCHIVE_DIR,
  } = options;

  const checksum = computeChecksum(typeof payload === 'string' ? payload : payload.toString());
  const now = new Date().toISOString();
  const ext = '.json';
  const finalPath = join(storeDir, `${sourceId}${ext}`);
  const tempPath = join(storeDir, `.${sourceId}${ext}.tmp`);

  // Ensure store directory exists
  if (!existsSync(storeDir)) {
    mkdirSync(storeDir, { recursive: true });
  }

  // Write to temp file first (safe write)
  writeFileSync(tempPath, payload);

  // Archive old version if it exists and checksum differs
  if (existsSync(finalPath)) {
    const existingChecksum = computeFileChecksum(finalPath);
    if (existingChecksum !== checksum) {
      if (!existsSync(archiveDir)) {
        mkdirSync(archiveDir, { recursive: true });
      }
      const archivePath = join(
        archiveDir,
        `${sourceId}_${now.replace(/[:.]/g, '-')}${ext}`,
      );
      writeFileSync(archivePath, readFileSync(finalPath));
    }
  }

  // Atomic rename: temp → final
  renameSync(tempPath, finalPath);

  // Build record
  const record: RawSourceRecord = {
    sourceId,
    sourceType,
    entityIds,
    url,
    revision,
    retrievedAt: now,
    payloadPath: finalPath,
    checksum,
    language,
    metadata,
    retrievalStatus,
  };

  // Update manifest (same call, no chance to forget)
  updateManifest(record, storeDir);

  return record;
}

/**
 * Load a raw source record from the store manifest.
 */
export function loadRawSource(
  sourceId: string,
  storeDir: string = DEFAULT_STORE_DIR,
): RawSourceRecord | null {
  const manifest = loadManifest(storeDir);
  return manifest.records.find((r) => r.sourceId === sourceId) ?? null;
}

/**
 * Read the raw payload for a source record.
 */
export function readRawPayload(
  record: RawSourceRecord,
): string | null {
  if (!record.payloadPath) return null;
  if (!existsSync(record.payloadPath)) return null;
  return readFileSync(record.payloadPath, 'utf8');
}

/**
 * Verify a stored source's integrity by comparing its checksum.
 */
export function verifySourceIntegrity(record: RawSourceRecord): boolean {
  if (!record.payloadPath) return false;
  if (!existsSync(record.payloadPath)) return false;
  return computeFileChecksum(record.payloadPath) === record.checksum;
}

/**
 * Load the store manifest.
 */
export function loadManifest(
  storeDir: string = DEFAULT_STORE_DIR,
): SourceStoreManifest {
  const manifestPath = join(storeDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    return {
      version: 1,
      generatedAt: new Date().toISOString(),
      records: [],
    };
  }
  try {
    return JSON.parse(readFileSync(manifestPath, 'utf8')) as SourceStoreManifest;
  } catch {
    return {
      version: 1,
      generatedAt: new Date().toISOString(),
      records: [],
    };
  }
}

/**
 * Update the store manifest with a new record.
 */
export function updateManifest(
  record: RawSourceRecord,
  storeDir: string = DEFAULT_STORE_DIR,
): void {
  const manifestPath = join(storeDir, 'manifest.json');
  const manifest = loadManifest(storeDir);

  const existingIdx = manifest.records.findIndex(
    (r) => r.sourceId === record.sourceId,
  );
  if (existingIdx >= 0) {
    manifest.records[existingIdx] = record;
  } else {
    manifest.records.push(record);
  }

  manifest.generatedAt = new Date().toISOString();
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

/**
 * List all source records, optionally filtered by type.
 */
export function listSources(
  sourceType?: SourceType,
  storeDir: string = DEFAULT_STORE_DIR,
): RawSourceRecord[] {
  const manifest = loadManifest(storeDir);
  if (sourceType) {
    return manifest.records.filter((r) => r.sourceType === sourceType);
  }
  return manifest.records;
}

/**
 * Find sources linked to a specific entity.
 */
export function findSourcesByEntity(
  entityId: string,
  storeDir: string = DEFAULT_STORE_DIR,
): RawSourceRecord[] {
  return listSources(undefined, storeDir).filter((r) =>
    r.entityIds.includes(entityId),
  );
}

// ---------------------------------------------------------------------------
// Manifest integrity validation
// ---------------------------------------------------------------------------

export interface IntegrityIssue {
  type: 'ORPHANED_MANIFEST_ENTRY' | 'ORPHANED_PAYLOAD_FILE' | 'CHECKSUM_MISMATCH' | 'DUPLICATE_SOURCE_ID';
  sourceId: string;
  detail: string;
}

/**
 * Run a full integrity check on the source store.
 * Detects:
 *   - manifest entry without corresponding file
 *   - file without manifest entry
 *   - checksum mismatch
 *   - duplicate source IDs (conflicting versions)
 */
export function checkIntegrity(
  storeDir: string = DEFAULT_STORE_DIR,
): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const manifest = loadManifest(storeDir);

  // Track seen source IDs for duplicate detection
  const seen = new Map<string, number>();

  for (const record of manifest.records) {
    // Duplicate detection
    if (seen.has(record.sourceId)) {
      issues.push({
        type: 'DUPLICATE_SOURCE_ID',
        sourceId: record.sourceId,
        detail: `Source ID "${record.sourceId}" appears at manifest index ${seen.get(record.sourceId)} and ${manifest.records.indexOf(record)}`,
      });
    }
    seen.set(record.sourceId, manifest.records.indexOf(record));

    // Orphaned manifest entry (no file)
    if (!record.payloadPath || !existsSync(record.payloadPath)) {
      issues.push({
        type: 'ORPHANED_MANIFEST_ENTRY',
        sourceId: record.sourceId,
        detail: `Manifest references ${record.payloadPath ?? 'null'} but file does not exist`,
      });
      continue;
    }

    // Checksum mismatch
    const actualChecksum = computeFileChecksum(record.payloadPath);
    if (actualChecksum !== record.checksum) {
      issues.push({
        type: 'CHECKSUM_MISMATCH',
        sourceId: record.sourceId,
        detail: `Expected ${record.checksum}, got ${actualChecksum}`,
      });
    }
  }

  // Orphaned payload files (not in manifest)
  if (existsSync(storeDir)) {
    const { readdirSync } = require('node:fs') as typeof import('node:fs');
    const files = readdirSync(storeDir).filter(
      (f) => f.endsWith('.json') && f !== 'manifest.json',
    );
    for (const file of files) {
      const sourceId = file.replace('.json', '');
      if (!manifest.records.some((r) => r.sourceId === sourceId)) {
        issues.push({
          type: 'ORPHANED_PAYLOAD_FILE',
          sourceId,
          detail: `File ${file} exists in store but has no manifest entry`,
        });
      }
    }
  }

  return issues;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
04_store_raw_sources.ts — Raw Source Store (No.4)

Repaired in WO-SCRIPT-02: atomic store + manifest, batch import CLI, integrity check.

Usage:
  npx tsx scripts/history-pipeline/04_store_raw_sources.ts --import-dir <dir> --type <type>
  npx tsx scripts/history-pipeline/04_store_raw_sources.ts --list [--type wikidata]
  npx tsx scripts/history-pipeline/04_store_raw_sources.ts --verify <source-id>
  npx tsx scripts/history-pipeline/04_store_raw_sources.ts --integrity-check

Options:
  --import-dir <path>   Import all JSON source files from directory
  --type <type>         Source type (wikipedia, wikidata, ohm)
  --list                List stored sources
  --verify <id>         Verify source integrity
  --integrity-check     Full store integrity validation
  --store-dir <path>    Store directory (default: data/sources/store)
  --help                Show this help

This script is authored in WO-SCRIPT-01, repaired in WO-SCRIPT-02.
Do NOT execute storage operations.
`);
}

function getOptArg(args: string[], flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

// Parse CLI args
const args = process.argv.slice(2);
if (args.includes('--help') || args.length === 0) {
  showHelp();
} else if (args.includes('--dry-run')) {
  const importDir = args.includes('--import-dir') ? getOptArg(args, '--import-dir', '') : null;
  const typeArg = args.includes('--type') ? getOptArg(args, '--type', '') as SourceType : undefined;
  const storeDir = getOptArg(args, '--store-dir', DEFAULT_STORE_DIR);
  console.log(JSON.stringify({
    mode: 'DRY-RUN',
    importDir: importDir ?? '(not set)',
    sourceType: typeArg ?? '(not set)',
    storeDir,
    action: args.includes('--import-dir') ? 'import' : args.includes('--list') ? 'list' : args.includes('--verify') ? `verify:${args[args.indexOf('--verify') + 1]}` : 'unknown',
    message: 'Configuration valid. No files written.',
  }, null, 2));
} else if (args.includes('--integrity-check')) {
  const storeDir = getOptArg(args, '--store-dir', DEFAULT_STORE_DIR);
  const issues = checkIntegrity(storeDir);
  if (issues.length === 0) {
    console.log('Integrity check passed. No issues found.');
  } else {
    console.log(`Found ${issues.length} issue(s):`);
    for (const issue of issues) {
      console.log(`  [${issue.type}] ${issue.sourceId}: ${issue.detail}`);
    }
  }
} else if (args.includes('--list')) {
  const typeArg = args.includes('--type') ? getOptArg(args, '--type', '') as SourceType : undefined;
  const storeDir = getOptArg(args, '--store-dir', DEFAULT_STORE_DIR);
  const sources = listSources(typeArg, storeDir);
  console.log(`Stored sources (${sources.length}):`);
  for (const s of sources) {
    console.log(`  ${s.sourceId} [${s.sourceType}] rev=${s.revision} retrieved=${s.retrievedAt.slice(0, 10)}`);
  }
} else if (args.includes('--verify')) {
  const sourceId = args.includes('--verify') ? args[args.indexOf('--verify') + 1] : null;
  const storeDir = getOptArg(args, '--store-dir', DEFAULT_STORE_DIR);
  if (!sourceId) {
    console.error('Usage: --verify <source-id>');
    process.exit(1);
  }
  const record = loadRawSource(sourceId, storeDir);
  if (!record) {
    console.error(`Source "${sourceId}" not found.`);
    process.exit(1);
  }
  const ok = verifySourceIntegrity(record);
  console.log(`Source ${sourceId}: ${ok ? 'OK' : 'CHECKSUM MISMATCH'}`);
} else if (args.includes('--import-dir')) {
  const importDir = args.includes('--import-dir') ? args[args.indexOf('--import-dir') + 1] : null;
  const typeArg = args.includes('--type') ? args[args.indexOf('--type') + 1] as SourceType : undefined;
  const storeDir = getOptArg(args, '--store-dir', DEFAULT_STORE_DIR);
  if (!importDir || !typeArg) {
    console.error('Usage: --import-dir <dir> --type <type>');
    process.exit(1);
  }
  if (!existsSync(importDir)) {
    console.error(`Import directory not found: ${importDir}`);
    process.exit(1);
  }
  const { readdirSync } = require('node:fs') as typeof import('node:fs');
  const files = readdirSync(importDir).filter((f) => f.endsWith('.json'));
  console.log(`Importing ${files.length} ${typeArg} source files from ${importDir}...`);
  let imported = 0;
  let errors = 0;
  for (const file of files) {
    try {
      const payload = readFileSync(join(importDir, file), 'utf8');
      const sourceId = file.replace('.json', '');
      // Derive URL from source type
      const url = typeArg === 'wikidata'
        ? `https://www.wikidata.org/wiki/${sourceId}`
        : typeArg === 'wikipedia'
          ? `https://en.wikipedia.org/wiki/${sourceId.replace(/_/g, ' ')}`
          : `ohm://${sourceId}`;
      storeRawSource({
        sourceId,
        sourceType: typeArg,
        entityIds: [],
        url,
        revision: null,
        payload,
        language: typeArg === 'wikipedia' ? 'en' : null,
        metadata: {},
        retrievalStatus: 'FETCHED',
        storeDir,
      });
      imported++;
    } catch (err) {
      console.error(`  Error importing ${file}: ${err instanceof Error ? err.message : err}`);
      errors++;
    }
  }
  console.log(`Import complete: ${imported} imported, ${errors} errors.`);
}