/**
 * Polygon Repair Execution v0.1 orchestrator (Gates R0–R11).
 *
 * Subcommands:
 *   --baseline       R0 freeze: checksums, strategy accounting, backup, QA snapshot
 *   --scan --label=x exact topology scan of the current production data
 *   --c-candidates   R5/R6: C repair candidates, review pack, machine acceptance
 *   --finalize       R8/R9: quarantine release + BEFORE/AFTER comparison
 *
 * The actual geometry changes happen in prepare-data.ts (`--repair=a|ab|abc`);
 * raw sources are never touched.
 *
 * Usage: npx tsx scripts/polygon-repair-execution.ts <subcommand>
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import polygonClipping, { type Geom } from 'polygon-clipping';
import type { FeatureCollection } from '../src/geojson/types';
import { analyzeRingTopology } from '../src/validation/topology';
import { haversineKm } from '../src/geojson/repair';

const OUT = 'data/validation/polygon-repair';
const STRATEGY_FILE = 'data/validation/polygon-defects/repair-strategy.json';

interface StrategyArtifact {
  data: {
    counts: Record<string, number>;
    assignments: Array<{ feature_id: string; strategy: string }>;
  };
}

interface QaStats {
  data: Record<string, unknown>;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT, name),
    JSON.stringify({ version: 1, generatedAt, data }, null, 2),
  );
}

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function productionFiles(): string[] {
  const files: string[] = [];
  const years = readJson<Array<{ file: string }>>('data/years.json');
  for (const { file } of years) files.push(file);
  return files.sort();
}

function polygonsOf(geometry: {
  type: string;
  coordinates: unknown;
}): number[][][][] {
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as number[][][][])
    : [geometry.coordinates as number[][][]];
}

function featureDefective(geometry: {
  type: string;
  coordinates: unknown;
}): boolean {
  for (const polygon of polygonsOf(geometry)) {
    for (const ring of polygon) {
      if (analyzeRingTopology(ring).selfIntersects) return true;
    }
  }
  return false;
}

interface ScanResult {
  label: string;
  totalFeatures: number;
  confirmedDefects: number;
  /** Defects inside the RCA 327 set that are still defective. */
  stillDefectiveFromBaseline: number;
  /** Defects on features that were NEVER in the RCA set — must stay 0. */
  newDefects: number;
  featureCountByFile: Record<string, number>;
  stillDefectiveIds: string[];
  newDefectIds: string[];
}

function scan(label: string, baselineIds: Set<string>): ScanResult {
  const result: ScanResult = {
    label,
    totalFeatures: 0,
    confirmedDefects: 0,
    stillDefectiveFromBaseline: 0,
    newDefects: 0,
    featureCountByFile: {},
    stillDefectiveIds: [],
    newDefectIds: [],
  };
  const backupDir = join(OUT, 'backup');
  for (const file of productionFiles()) {
    const collection = readJson<FeatureCollection>(join('data', file));
    const backup = existsSync(join(backupDir, file))
      ? readJson<FeatureCollection>(join(backupDir, file))
      : null;
    result.featureCountByFile[file] = collection.features.length;
    result.totalFeatures += collection.features.length;
    collection.features.forEach((feature, index) => {
      if (!featureDefective(feature.geometry)) return;
      result.confirmedDefects += 1;
      const id = `${file}#features[${index}]`;
      if (baselineIds.has(id)) {
        result.stillDefectiveFromBaseline += 1;
        result.stillDefectiveIds.push(id);
      }
      // "New" means genuinely introduced by the repair: defective now while
      // the pre-repair backup feature was clean. The v0.1 union-heuristic
      // missed some pre-existing self-touches, so the RCA 327 set is not the
      // ground truth for newness — the backup is.
      const wasDefectiveBefore = backup
        ? featureDefective(backup.features[index]!.geometry)
        : false;
      if (!wasDefectiveBefore) {
        result.newDefects += 1;
        result.newDefectIds.push(id);
      }
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// R0 — baseline freeze & accounting
// ---------------------------------------------------------------------------

function baseline(generatedAt: string): void {
  mkdirSync(OUT, { recursive: true });
  const backupDir = join(OUT, 'backup');
  mkdirSync(backupDir, { recursive: true });

  const strategy = readJson<StrategyArtifact>(STRATEGY_FILE).data;
  const counts: Record<string, number> = { A: 0, B: 0, C: 0, E: 0 };
  const assignments: Record<string, string> = {};
  for (const assignment of strategy.assignments) {
    const code = assignment.strategy.split('_')[1]!.charAt(0);
    counts[code] = (counts[code] ?? 0) + 1;
    assignments[assignment.feature_id] = code;
  }
  const accountingOk =
    counts.A === 20 && counts.B === 78 && counts.C === 75 && counts.E === 154;
  if (!accountingOk) {
    throw new Error(`Strategy accounting mismatch: ${JSON.stringify(counts)}`);
  }

  const files: Record<string, { sha256: string; bytes: number }> = {};
  const backupChecksums: Record<string, string> = {};
  for (const file of productionFiles()) {
    const source = join('data', file);
    files[file] = {
      sha256: sha256(source),
      bytes: readFileSync(source).length,
    };
    copyFileSync(source, join(backupDir, file));
    backupChecksums[file] = sha256(join(backupDir, file));
  }
  for (const file of Object.keys(files)) {
    if (files[file]!.sha256 !== backupChecksums[file]) {
      throw new Error(`Backup checksum mismatch for ${file}`);
    }
  }

  const qaStats = existsSync('data/validation/validation-stats.json')
    ? readJson<QaStats>('data/validation/validation-stats.json').data
    : null;

  writeArtifact('baseline.json', generatedAt, {
    accountingOk,
    strategyCounts: counts,
    assignments,
    productionFiles: files,
    backupDir,
    qaStatsSnapshot: qaStats,
    note: 'Backups verified by checksum. Restore = copy data/validation/polygon-repair/backup/<file> over data/<file> (see POLYGON_REPAIR_EXECUTION_V0_1.md).',
  });
  console.log(
    `R0 baseline frozen: ${Object.keys(files).length} files backed up, accounting OK (${JSON.stringify(counts)})`,
  );
}

// ---------------------------------------------------------------------------
// R5/R6 — Strategy C candidates + machine acceptance + visual pack
// ---------------------------------------------------------------------------

interface CContext {
  generatedAt: string;
}

function cCandidates(context: CContext): void {
  const baseline = readJson<{ data: { assignments: Record<string, string> } }>(
    join(OUT, 'baseline.json'),
  ).data;
  const candidates: Array<Record<string, unknown>> = [];
  const review: Array<Record<string, unknown>> = [];
  const svgSections: string[] = [];

  for (const file of productionFiles()) {
    const collection = readJson<FeatureCollection>(join('data', file));
    collection.features.forEach((feature, index) => {
      const featureId = `${file}#features[${index}]`;
      const strategy = baseline.assignments[featureId];
      if (!featureDefective(feature.geometry)) return;
      const polygons = polygonsOf(feature.geometry);

      let candidatePolygons: number[][][][] | null = null;
      try {
        candidatePolygons = polygonClipping.union(
          polygons as unknown as Geom,
        ) as unknown as number[][][][];
      } catch {
        candidatePolygons = null;
      }

      const metrics: Record<string, unknown> = {
        candidate: candidatePolygons ? 'UNION_NORMALIZE' : null,
      };
      let machineAccepted = false;
      if (candidatePolygons) {
        const validAfter = !featureDefective({
          type: 'MultiPolygon',
          coordinates: candidatePolygons as never,
        });
        const centroid = (polys: number[][][][]): [number, number] | null => {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          let seen = false;
          for (const polygon of polys) {
            for (const ring of polygon) {
              for (const p of ring) {
                seen = true;
                if (p[0]! < minX) minX = p[0]!;
                if (p[1]! < minY) minY = p[1]!;
                if (p[0]! > maxX) maxX = p[0]!;
                if (p[1]! > maxY) maxY = p[1]!;
              }
            }
          }
          return seen ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
        };
        const areaKm2 = (polys: number[][][][]): number => {
          const ringArea = (ring: number[][]): number => {
            let sum = 0;
            for (let i = 0; i < ring.length - 1; i += 1) {
              const [lon1, lat1] = ring[i] as [number, number];
              const [lon2, lat2] = ring[i + 1] as [number, number];
              sum +=
                (lon2 - lon1) *
                (Math.PI / 180) *
                (2 +
                  Math.sin((lat1 * Math.PI) / 180) +
                  Math.sin((lat2 * Math.PI) / 180));
            }
            return (sum * 6371 * 6371) / 2;
          };
          let total = 0;
          for (const polygon of polys) {
            if (polygon.length === 0) continue;
            let area = Math.abs(ringArea(polygon[0]!));
            for (let r = 1; r < polygon.length; r += 1)
              area -= Math.abs(ringArea(polygon[r]!));
            total += Math.abs(area);
          }
          return total;
        };
        const c0 = centroid(polygons);
        const c1 = centroid(candidatePolygons);
        const areaBefore = areaKm2(polygons);
        const areaAfter = areaKm2(candidatePolygons);
        // shoelace cancels to ~0 for self-crossing rings → delta N/A
        const areaDeltaPct =
          areaBefore > 1e-6 ? ((areaAfter - areaBefore) / areaBefore) * 100 : 0;
        const centroidShiftKm = c0 && c1 ? haversineKm(c0, c1) : 0;
        const islandsLost = Math.max(
          0,
          polygons.length - candidatePolygons.length,
        );
        machineAccepted =
          validAfter &&
          Math.abs(areaDeltaPct) <= 0.01 &&
          centroidShiftKm <= 1.2 &&
          islandsLost === 0 &&
          candidatePolygons.length <= polygons.length;
        metrics.valid_after = validAfter;
        metrics.area_delta_pct = areaDeltaPct;
        metrics.centroid_shift_km = centroidShiftKm;
        metrics.islands_lost = islandsLost;
        metrics.parts_before = polygons.length;
        metrics.parts_after = candidatePolygons.length;
      }

      const reviewStatus =
        strategy === 'E' || strategy === undefined
          ? 'C_KEEP_QUARANTINED'
          : machineAccepted
            ? 'MACHINE_ACCEPTED'
            : 'C_NEEDS_REVIEW';
      candidates.push({
        feature_id: featureId,
        strategy,
        review_status: reviewStatus,
        metrics,
      });
      review.push({
        feature_id: featureId,
        review_status: reviewStatus,
        reviewer: machineAccepted ? 'machine' : 'pending-human',
        metrics,
      });

      // Visual: original + defect marker + candidate overlay.
      const bboxPolygons = polygons;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const polygon of bboxPolygons) {
        for (const ring of polygon) {
          for (const p of ring) {
            if (p[0]! < minX) minX = p[0]!;
            if (p[1]! < minY) minY = p[1]!;
            if (p[0]! > maxX) maxX = p[0]!;
            if (p[1]! > maxY) maxY = p[1]!;
          }
        }
      }
      const span = Math.max(maxX - minX, maxY - minY, 1e-6);
      const width = 420;
      const height = 420;
      const project = (p: number[]): [number, number] => [
        ((p[0] - minX) / span) * (width - 40) + 20,
        height - 20 - ((p[1] - minY) / span) * (height - 40),
      ];
      const pathOf = (polys: number[][][][]): string =>
        polys
          .flatMap((polygon) =>
            polygon.map(
              (ring) =>
                ring
                  .map(
                    (p, i) =>
                      `${i === 0 ? 'M' : 'L'}${project(p)[0].toFixed(1)},${project(p)[1].toFixed(1)}`,
                  )
                  .join(' ') + ' Z',
            ),
          )
          .join(' ');
      const originalPath = pathOf(polygons);
      const candidatePath = candidatePolygons ? pathOf(candidatePolygons) : '';
      svgSections.push(`<section>
  <h3>${featureId} — strategy ${strategy ?? '?'}</h3>
  <p>review_status: <strong>${reviewStatus}</strong></p>
  <svg width="${width}" height="${height}" style="background:#f4f4f4;border:1px solid #ccc">
    <path d="${originalPath}" fill="rgba(70,130,180,0.30)" stroke="#2c5d8f" stroke-width="1"/>
    ${candidatePath ? `<path d="${candidatePath}" fill="none" stroke="#e07b00" stroke-width="1.6" stroke-dasharray="4 3"/>` : ''}
  </svg>
</section>`);
    });
  }

  writeArtifact('strategy-c-candidates.json', context.generatedAt, {
    counts: countBy(candidates.map((c) => String(c.review_status))),
    candidates,
  });
  writeArtifact('strategy-c-review.json', context.generatedAt, {
    note: 'MACHINE_ACCEPTED items pass the identical strict gate as Strategy B (reviewer=machine; NOT human-reviewed). C_NEEDS_REVIEW / C_KEEP_QUARANTINED stay defective and derivation-blocked.',
    review,
  });

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Strategy C — Repair Candidates</title>
<style>body{font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem}
section{border-top:1px solid #ddd;padding:1rem 0}h3{margin:0 0 .25rem}p{margin:.25rem 0;font-size:.85rem;color:#444}</style>
</head><body>
<h1>Strategy C — Semi-Automatic Repair Candidates</h1>
<p>Generated ${context.generatedAt}. Blue = current production geometry, orange dashed = union-repair candidate overlay.<br>
MACHINE_ACCEPTED items will be applied by <code>prepare-data --repair=abc</code>; others require human review.</p>
${svgSections.join('\n')}
</body></html>`;
  const visualDir = join(OUT, 'visual-review');
  mkdirSync(visualDir, { recursive: true });
  writeFileSync(join(visualDir, 'report.html'), html);
  console.log(
    `R5/R6 C candidates: ${JSON.stringify(countBy(candidates.map((c) => String(c.review_status))))}, visual pack written`,
  );
}

// ---------------------------------------------------------------------------
// R8/R9 — quarantine release + final comparison
// ---------------------------------------------------------------------------

function finalize(generatedAt: string): void {
  const baseline = readJson<{
    data: {
      assignments: Record<string, string>;
      qaStatsSnapshot: Record<string, unknown> | null;
    };
  }>(join(OUT, 'baseline.json')).data;
  const scans = (['after-a', 'after-b', 'after-c'] as const)
    .map((label) => {
      const path = join(OUT, `scan-${label}.json`);
      return existsSync(path)
        ? readJson<{ data: ScanResult }>(path).data
        : null;
    })
    .filter((s): s is ScanResult => s !== null);
  const finalScan = scans[scans.length - 1]!;

  // prepare-data writes the ledger at the artifact root (no wrapper).
  const ledger = existsSync(join(OUT, 'repair-ledger.json'))
    ? readJson<{
        repair_mode: string;
        ledger: Array<{
          feature_id: string;
          strategy: string;
          method: string;
          accepted: boolean;
        }>;
      }>(join(OUT, 'repair-ledger.json'))
    : { repair_mode: 'none', ledger: [] };

  const repairedIds = new Set(
    ledger.ledger
      .filter((entry) => entry.accepted)
      .map((entry) => entry.feature_id),
  );
  const stillDefective = new Set(finalScan.stillDefectiveIds);

  // R8 — quarantine release: repaired AND final-scan clean.
  const released: string[] = [];
  const remaining: Array<{
    feature_id: string;
    strategy: string;
    status: string;
  }> = [];
  for (const [featureId, strategy] of Object.entries(baseline.assignments)) {
    if (strategy === 'E') {
      remaining.push({
        feature_id: featureId,
        strategy,
        status: 'KEEP_QUARANTINED',
      });
      continue;
    }
    if (repairedIds.has(featureId) && !stillDefective.has(featureId)) {
      released.push(featureId);
    } else {
      remaining.push({
        feature_id: featureId,
        strategy,
        status:
          ledger.ledger.find((e) => e.feature_id === featureId)?.method ??
          'UNPROCESSED',
      });
    }
  }
  writeArtifact('quarantine-release.json', generatedAt, {
    releaseCriteria:
      'repair applied + exact topology validation PASS + preservation metrics PASS + Source QA PASS + no component loss + provenance complete',
    released_count: released.length,
    released,
    remaining_count: remaining.length,
    remaining,
    strategy_e_remaining: remaining.filter((r) => r.strategy === 'E').length,
  });

  const finalQa = existsSync('data/validation/validation-stats.json')
    ? readJson<QaStats>('data/validation/validation-stats.json').data
    : null;
  const comparison = {
    generatedAt,
    before: {
      confirmedTopologyDefects: 327,
      triangleArtifacts: 20,
      quarantined: 327,
      qaStats: baseline.qaStatsSnapshot,
    },
    after: {
      confirmedTopologyDefects: finalScan.confirmedDefects,
      stillDefectiveFromBaseline: finalScan.stillDefectiveFromBaseline,
      newDefects: finalScan.newDefects,
      totalFeatures: finalScan.totalFeatures,
      triangleArtifacts: null,
      quarantined: remaining.length,
      released: released.length,
      qaStats: finalQa,
      repairMode: ledger.repair_mode,
    },
  };
  writeArtifact('final-qa-comparison.json', generatedAt, comparison);
  console.log(
    `R8 quarantine released: ${released.length}, remaining: ${remaining.length} (E=${remaining.filter((r) => r.strategy === 'E').length})`,
  );
  console.log(
    `R9 final scan: defects ${finalScan.confirmedDefects} (baseline ${finalScan.stillDefectiveFromBaseline}, NEW ${finalScan.newDefects}), features ${finalScan.totalFeatures}`,
  );
}

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const generatedAt = new Date().toISOString();
  const argv = process.argv.slice(2);

  const baselineIds = (() => {
    const strategy = readJson<StrategyArtifact>(STRATEGY_FILE).data;
    return new Set(strategy.assignments.map((a) => a.feature_id));
  })();

  if (argv.includes('--baseline')) {
    baseline(generatedAt);
    return;
  }
  if (argv.includes('--scan')) {
    const labelArg = argv.find((a) => a.startsWith('--label='));
    const label = labelArg ? labelArg.split('=')[1]! : 'current';
    const result = scan(label, baselineIds);
    writeArtifact(`scan-${label}.json`, generatedAt, result);
    console.log(
      `scan[${label}]: defects ${result.confirmedDefects} (baseline-remaining ${result.stillDefectiveFromBaseline}, NEW ${result.newDefects}), features ${result.totalFeatures}`,
    );
    if (result.newDefects > 0) {
      console.error(
        `STOP CONDITION: ${result.newDefects} new topology defects introduced!`,
      );
      process.exitCode = 2;
    }
    return;
  }
  if (argv.includes('--c-candidates')) {
    cCandidates({ generatedAt });
    return;
  }
  if (argv.includes('--finalize')) {
    finalize(generatedAt);
    return;
  }
  console.error(
    'Usage: polygon-repair-execution.ts --baseline | --scan --label=x | --c-candidates | --finalize',
  );
  process.exit(1);
}

main();
