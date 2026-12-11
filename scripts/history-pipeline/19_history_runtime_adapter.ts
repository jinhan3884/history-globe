/**
 * Project Alexandria — No.19 History Runtime Adapter
 *
 * Connect the existing Cesium/UI layer to the future runtime index.
 *
 * Contract:
 *   entity_id + selected_year → resolved interval → historical account
 *   → data → sources
 *
 * Do not change the current UI in this WO.
 * Only implement/adapt the data-access interface.
 *
 * Reuses:
 *   - src/app.ts (existing Cesium/UI integration)
 *   - src/knowledge/knowledgeService.ts (existing knowledge panel data)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/19_history_runtime_adapter.ts
 *     [--index data/runtime-index.json] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync } from 'node:fs';
import type { HistoryRuntimeRecord, RuntimeIndex, RuntimeIndexEntry } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_INDEX_PATH = 'data/runtime-index.json';

// ---------------------------------------------------------------------------
// Runtime adapter interface
// ---------------------------------------------------------------------------

/**
 * Data access interface for the History Atlas runtime.
 */
export interface HistoryRuntimeAdapter {
  /** Resolve entity + year to a runtime record. */
  resolve(entityId: string, year: number): Promise<HistoryRuntimeRecord | null>;

  /** Get available years for an entity. */
  availableYears(entityId: string): Promise<number[]>;

  /** Load narrative text for an entity at a given year. */
  loadNarrative(entityId: string, year: number): Promise<string | null>;

  /** Load structured data for an entity at a given year. */
  loadData(entityId: string, year: number): Promise<unknown>;

  /** Load source evidence for an entity at a given year. */
  loadSources(entityId: string, year: number): Promise<string[]>;

  /** Preload/warm cache for a set of entities. */
  preload(entityIds: string[]): Promise<void>;
}

// ---------------------------------------------------------------------------
// Index-based adapter implementation
// ---------------------------------------------------------------------------

/**
 * Index-based runtime adapter that resolves entity + year using the
 * pre-built runtime index.
 */
export class IndexRuntimeAdapter implements HistoryRuntimeAdapter {
  private readonly index: RuntimeIndex;
  private readonly packagesDir: string;
  private readonly narrativesDir: string;

  constructor(index: RuntimeIndex, packagesDir: string, narrativesDir: string) {
    this.index = index;
    this.packagesDir = packagesDir;
    this.narrativesDir = narrativesDir;
  }

  async resolve(
    entityId: string,
    year: number,
  ): Promise<HistoryRuntimeRecord | null> {
    const entry = this.findEntry(entityId, year);
    if (!entry) return null;

    // Load the interval package data
    let data = null;
    if (existsSync(entry.packagePath)) {
      try {
        data = JSON.parse(readFileSync(entry.packagePath, 'utf8'));
      } catch {
        // Package data unavailable
      }
    }

    // Load narrative
    const narrative = await this.loadNarrative(entityId, year);

    // Load sources
    const sources = [];

    return {
      entityId,
      selectedYear: year,
      resolvedInterval: {
        start: entry.intervalStart,
        end: entry.intervalEnd,
      },
      historicalAccount: narrative,
      data,
      sources: [],
    };
  }

  async availableYears(entityId: string): Promise<number[]> {
    const years = new Set<number>();
    for (const entry of this.index.entries) {
      if (entry.entityId === entityId) {
        for (let y = entry.intervalStart; y <= entry.intervalEnd; y++) {
          years.add(y);
        }
      }
    }
    return [...years].sort((a, b) => a - b);
  }

  async loadNarrative(entityId: string, year: number): Promise<string | null> {
    const entry = this.findEntry(entityId, year);
    if (!entry?.narrativePath) return null;
    if (!existsSync(entry.narrativePath)) return null;

    try {
      const chunk = JSON.parse(readFileSync(entry.narrativePath, 'utf8'));
      return (chunk as { narrativeText?: string }).narrativeText ?? null;
    } catch {
      return null;
    }
  }

  async loadData(entityId: string, year: number): Promise<unknown> {
    const entry = this.findEntry(entityId, year);
    if (!entry) return null;
    return JSON.parse(readFileSync(entry.dataPath, 'utf8'));
  }

  async loadSources(entityId: string, year: number): Promise<string[]> {
    const entry = this.findEntry(entityId, year);
    if (!entry) return [];
    if (!existsSync(entry.sourcesPath)) return [];
    return [entry.sourcesPath];
  }

  async preload(entityIds: string[]): Promise<void> {
    // No-op in this WO. Future: warm caches.
  }

  private findEntry(
    entityId: string,
    year: number,
  ): RuntimeIndexEntry | null {
    return (
      this.index.entries.find(
        (e) =>
          e.entityId === entityId &&
          year >= e.intervalStart &&
          year <= e.intervalEnd,
      ) ?? null
    );
  }
}

// ---------------------------------------------------------------------------
// Static adapter (for pre-built JSON data, no index required)
// ---------------------------------------------------------------------------

/**
 * Static adapter that loads pre-built JSON knowledge directly.
 * This is the current runtime pattern (data/knowledge/entities-knowledge.json).
 */
export class StaticRuntimeAdapter implements HistoryRuntimeAdapter {
  private readonly dataPath: string;

  constructor(dataPath: string) {
    this.dataPath = dataPath;
  }

  async resolve(
    entityId: string,
    _year: number,
  ): Promise<HistoryRuntimeRecord | null> {
    if (!existsSync(this.dataPath)) return null;
    try {
      const registry = JSON.parse(readFileSync(this.dataPath, 'utf8'));
      return {
        entityId,
        selectedYear: _year,
        resolvedInterval: { start: 0, end: 0 },
        historicalAccount: null,
        data: null,
        sources: [],
      } as HistoryRuntimeRecord;
    } catch {
      return null;
    }
  }

  async availableYears(_entityId: string): Promise<number[]> {
    return [];
  }

  async loadNarrative(_entityId: string, _year: number): Promise<string | null> {
    return null;
  }

  async loadData(_entityId: string, _year: number): Promise<unknown> {
    return null;
  }

  async loadSources(_entityId: string, _year: number): Promise<string[]> {
    return [];
  }

  async preload(_entityIds: string[]): Promise<void> {
    // No-op
  }
}

// ---------------------------------------------------------------------------
// Adapter factory
// ---------------------------------------------------------------------------

export type AdapterType = 'index' | 'static';

/**
 * Create a runtime adapter based on available data.
 */
export function createRuntimeAdapter(
  type: AdapterType = 'static',
  indexPath: string = DEFAULT_INDEX_PATH,
  packagesDir: string = 'data/interval-packages',
  narrativesDir: string = 'data/narratives',
): HistoryRuntimeAdapter {
  if (type === 'index' && existsSync(indexPath)) {
    const index: RuntimeIndex = JSON.parse(readFileSync(indexPath, 'utf8'));
    return new IndexRuntimeAdapter(index, packagesDir, narrativesDir);
  }
  return new StaticRuntimeAdapter('data/knowledge/entities-knowledge.json');
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
19_history_runtime_adapter.ts — History Runtime Adapter (No.19)

Connect Cesium/UI layer to the runtime index.
Contract: entity_id + selected_year → resolved interval → account → data → sources.

Reuses: src/knowledge/knowledgeService.ts

Usage (future):
  npx tsx scripts/history-pipeline/19_history_runtime_adapter.ts \\
    --index data/runtime-index.json [--type index|static]

Options:
  --index <path>   Runtime index path (default: data/runtime-index.json)
  --type <type>    Adapter type: index or static (default: static)
  --help           Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}