/**
 * Project Alexandria — No.18b Export Structured Data
 *
 * Prepare database-neutral structured export.
 * Do not migrate to PostgreSQL now.
 *
 * Design the output so PostgreSQL/JSONB can be adopted later without
 * rewriting the historical pipeline:
 *   - Each table is a JSON array with a flat schema
 *   - Primary keys are stable IDs
 *   - Foreign keys are explicit ID references
 *   - No nested document structures inside table rows
 *
 * Reuses:
 *   - data/kg/*.json (edge/node model)
 *   - data/change-cause/*.json (relational JSON artifacts)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/18b_export_structured_data.ts
 *     [--observations data/observations.json] [--changes data/changes.json]
 *     [--output <dir>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/export';

// ---------------------------------------------------------------------------
// Export table schema
// ---------------------------------------------------------------------------

export interface ExportedTable<T> {
  table: string;
  version: number;
  generatedAt: string;
  /** Column schema for future PostgreSQL/JSONB mapping. */
  schema: Array<{ column: string; type: 'text' | 'integer' | 'float' | 'boolean' | 'timestamp' | 'jsonb' }>;
  rows: T[];
}

// ---------------------------------------------------------------------------
// Table builders
// ---------------------------------------------------------------------------

export interface ExportableEntity {
  entityId: string;
  name: string;
  aliases: string[];
  firstYear: number | null;
  lastYear: number | null;
}

export interface ExportableObservation {
  id: string;
  entityId: string;
  intervalStart: number;
  intervalEnd: number;
  territory: string | null;
  capital: string | null;
  status: string | null;
  government: string | null;
  sourceStatus: string;
}

export interface ExportableChange {
  id: string;
  entityId: string;
  fromIntervalStart: number;
  fromIntervalEnd: number;
  toIntervalStart: number;
  toIntervalEnd: number;
  changeType: string;
  description: string;
  confidence: string;
}

/**
 * Build the entities table.
 */
export function buildEntitiesTable(
  entities: ExportableEntity[],
): ExportedTable<ExportableEntity> {
  return {
    table: 'entities',
    version: 1,
    generatedAt: new Date().toISOString(),
    schema: [
      { column: 'entity_id', type: 'text' },
      { column: 'name', type: 'text' },
      { column: 'aliases', type: 'jsonb' },
      { column: 'first_year', type: 'integer' },
      { column: 'last_year', type: 'integer' },
    ],
    rows: entities,
  };
}

/**
 * Build the observations table.
 */
export function buildObservationsTable(
  observations: ExportableObservation[],
): ExportedTable<ExportableObservation> {
  return {
    table: 'observations',
    version: 1,
    generatedAt: new Date().toISOString(),
    schema: [
      { column: 'id', type: 'text' },
      { column: 'entity_id', type: 'text' },
      { column: 'interval_start', type: 'integer' },
      { column: 'interval_end', type: 'integer' },
      { column: 'territory', type: 'text' },
      { column: 'capital', type: 'text' },
      { column: 'status', type: 'text' },
      { column: 'government', type: 'text' },
      { column: 'source_status', type: 'text' },
    ],
    rows: observations,
  };
}

/**
 * Build the changes table.
 */
export function buildChangesTable(
  changes: ExportableChange[],
): ExportedTable<ExportableChange> {
  return {
    table: 'changes',
    version: 1,
    generatedAt: new Date().toISOString(),
    schema: [
      { column: 'id', type: 'text' },
      { column: 'entity_id', type: 'text' },
      { column: 'from_interval_start', type: 'integer' },
      { column: 'from_interval_end', type: 'integer' },
      { column: 'to_interval_start', type: 'integer' },
      { column: 'to_interval_end', type: 'integer' },
      { column: 'change_type', type: 'text' },
      { column: 'description', type: 'text' },
      { column: 'confidence', type: 'text' },
    ],
    rows: changes,
  };
}

// ---------------------------------------------------------------------------
// Export writer
// ---------------------------------------------------------------------------

export interface StructuredExport {
  tables: ExportedTable<unknown>[];
  generatedAt: string;
}

/**
 * Write the structured export to disk.
 */
export function writeExport(
  exportData: StructuredExport,
  outputDir: string = DEFAULT_OUTPUT,
): void {
  if (!existsSync(outputDir)) {
    const { mkdirSync } = require('node:fs');
    mkdirSync(outputDir, { recursive: true });
  }

  for (const table of exportData.tables) {
    writeFileSync(
      join(outputDir, `${table.table}.json`),
      JSON.stringify(table, null, 2),
    );
  }

  writeFileSync(
    join(outputDir, 'manifest.json'),
    JSON.stringify(
      {
        version: 1,
        generatedAt: exportData.generatedAt,
        tables: exportData.tables.map((t) => ({
          table: t.table,
          rowCount: t.rows.length,
          columns: t.schema.map((c) => c.column),
        })),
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
18b_export_structured_data.ts — Export Structured Data (No.18b)

Prepare database-neutral structured export for future PostgreSQL/JSONB.

Usage (future):
  npx tsx scripts/history-pipeline/18b_export_structured_data.ts \\
    --registries data/entities.json --observations data/observations.json \\
    --changes data/changes.json [--output data/export]

Options:
  --registries <path>    Entity registry JSON
  --observations <path>  Observations JSON
  --changes <path>       Changes JSON
  --output <dir>         Output directory (default: data/export)
  --help                 Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}