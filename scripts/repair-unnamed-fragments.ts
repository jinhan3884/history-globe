/**
 * Repair unnamed polygon fragments (dataset repair).
 *
 * A synthetic click on Seoul in the 1500 slice resolves to an *unnamed*
 * polygon drawn above the named `Korea` feature, so the knowledge panel shows
 * its neutral fallback. The rule in `src/geojson/unnamedFragments.ts` unions
 * such fragments into the named feature they overlap most, but only when the
 * decision is safe.
 *
 * This CLI:
 *   - loads one slice (default `data/world_1500.geojson`),
 *   - prints every decision (source index, parent, areas, fraction),
 *   - writes the repaired collection back with `--write` (default: dry run),
 *   - in dry-run mode also runs the rule over every `data/world_*.geojson`
 *     slice and reports what the rule would do dataset-wide, so the follow-up
 *     decision has a number (no writes).
 *
 * Usage:
 *   npx tsx scripts/repair-unnamed-fragments.ts [--file <path>] [--write]
 *     [--min-overlap <fraction>] [--report <path>]
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  findUnnamedFragmentMerges,
  mergeUnnamedFragments,
} from '../src/geojson/unnamedFragments';
import type {
  UnnamedFragmentDecision,
  UnnamedFragmentMergeOptions,
} from '../src/geojson/unnamedFragments';
import type { FeatureCollection } from '../src/geojson/types';

interface CliArgs {
  file: string;
  write: boolean;
  minOverlap: number;
  report: string | null;
}

const DEFAULT_FILE = 'data/world_1500.geojson';
const DEFAULT_MIN_OVERLAP = 0.5;

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    file: DEFAULT_FILE,
    write: false,
    minOverlap: DEFAULT_MIN_OVERLAP,
    report: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--file') {
      const value = argv[++i];
      if (value === undefined) throw new Error('--file needs a path');
      args.file = value;
    } else if (arg === '--write') {
      args.write = true;
    } else if (arg === '--min-overlap') {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value) || value < 0 || value > 1) {
        throw new Error(
          `--min-overlap needs a fraction in [0, 1]; got ${argv[i]}`,
        );
      }
      args.minOverlap = value;
    } else if (arg === '--report') {
      const value = argv[++i];
      if (value === undefined) throw new Error('--report needs a path');
      args.report = value;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return args;
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function loadCollection(path: string): FeatureCollection {
  return JSON.parse(readFileSync(path, 'utf8')) as FeatureCollection;
}

interface DecisionSummary {
  featuresIn: number;
  featuresOut: number;
  merged: number;
  skippedByReason: Record<string, number>;
}

function summarize(
  decisions: UnnamedFragmentDecision[],
  featuresIn: number,
  featuresOut: number,
): DecisionSummary {
  const skippedByReason: Record<string, number> = {};
  let merged = 0;
  for (const decision of decisions) {
    if (decision.action === 'merge') {
      merged += 1;
      continue;
    }
    const reason = decision.reason ?? 'unknown';
    skippedByReason[reason] = (skippedByReason[reason] ?? 0) + 1;
  }
  return { featuresIn, featuresOut, merged, skippedByReason };
}

function formatDecision(decision: UnnamedFragmentDecision): string {
  const parent =
    decision.parentIndex === null
      ? '-'
      : `${decision.parentIndex} (${decision.parentName})`;
  const outcome =
    decision.action === 'merge' ? 'merge' : `skip:${decision.reason}`;
  return [
    String(decision.sourceIndex).padStart(5),
    outcome.padEnd(22),
    parent.padEnd(26),
    `frag=${decision.fragmentArea.toFixed(3).padStart(10)}`,
    `overlap=${decision.overlapArea.toFixed(3).padStart(10)}`,
    `frac=${(decision.fraction * 100).toFixed(1).padStart(5)}%`,
  ].join('  ');
}

function formatSummary(summary: DecisionSummary): string[] {
  const skipped = Object.entries(summary.skippedByReason)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([reason, count]) => `${reason}=${count}`)
    .join(', ');
  return [
    `features: ${summary.featuresIn} in -> ${summary.featuresOut} out`,
    `merged:   ${summary.merged}`,
    `skipped:  ${skipped === '' ? '(none)' : skipped}`,
  ];
}

interface SliceScan {
  file: string;
  summary: DecisionSummary;
  decisions: UnnamedFragmentDecision[];
}

function scanDataset(options: UnnamedFragmentMergeOptions): SliceScan[] {
  const files = readdirSync('data')
    .filter((name) => name.startsWith('world_') && name.endsWith('.geojson'))
    .sort();
  const scans: SliceScan[] = [];
  for (const name of files) {
    const file = `data/${name}`;
    const collection = loadCollection(file);
    const decisions = findUnnamedFragmentMerges(collection, options);
    const featuresOut =
      collection.features.length -
      decisions.filter((decision) => decision.action === 'merge').length;
    scans.push({
      file,
      summary: summarize(decisions, collection.features.length, featuresOut),
      decisions,
    });
  }
  return scans;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const options: UnnamedFragmentMergeOptions = {
    minFragmentOverlap: args.minOverlap,
  };

  const before = loadCollection(args.file);
  const beforeHash = sha256File(args.file);
  const decisions = findUnnamedFragmentMerges(before, options);

  let afterHash: string | null = null;
  let featuresOut: number;
  if (args.write) {
    const merged = mergeUnnamedFragments(before, options);
    writeFileSync(args.file, JSON.stringify(merged));
    featuresOut = merged.features.length;
    afterHash = sha256File(args.file);
  } else {
    featuresOut =
      before.features.length -
      decisions.filter((decision) => decision.action === 'merge').length;
  }
  const summary = summarize(decisions, before.features.length, featuresOut);

  console.log(
    `[repair-unnamed-fragments] ${args.file} (${args.write ? 'write' : 'dry run'}, min-overlap=${args.minOverlap})`,
  );
  for (const line of formatSummary(summary)) console.log(`  ${line}`);
  console.log('  decisions:');
  if (decisions.length === 0) console.log('    (none)');
  else
    for (const decision of decisions)
      console.log(`    ${formatDecision(decision)}`);

  let datasetWide: SliceScan[] | null = null;
  if (!args.write) {
    datasetWide = scanDataset(options);
    const totalMerged = datasetWide.reduce(
      (sum, scan) => sum + scan.summary.merged,
      0,
    );
    const filesWithFragments = datasetWide.filter(
      (scan) => scan.decisions.length > 0,
    );
    console.log(
      `  dataset-wide dry run: ${datasetWide.length} slices, ${filesWithFragments.length} with fragments, ${totalMerged} merges total`,
    );
    for (const scan of filesWithFragments) {
      const skipped = Object.entries(scan.summary.skippedByReason)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([reason, count]) => `${reason}=${count}`)
        .join(', ');
      console.log(
        `    ${scan.file}: merged=${scan.summary.merged} skipped=[${skipped}]`,
      );
    }
  }

  if (args.report !== null) {
    mkdirSync(dirname(args.report), { recursive: true });
    writeFileSync(
      args.report,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          options,
          file: args.file,
          mode: args.write ? 'write' : 'dry-run',
          before: { sha256: beforeHash, features: before.features.length },
          after: args.write
            ? { sha256: afterHash, features: featuresOut }
            : { predictedFeatures: featuresOut },
          summary,
          decisions,
          datasetWide:
            datasetWide?.map((scan) => ({
              file: scan.file,
              summary: scan.summary,
              decisions: scan.decisions,
            })) ?? null,
        },
        null,
        2,
      ),
    );
    console.log(`  report written: ${args.report}`);
  }
}

main();
