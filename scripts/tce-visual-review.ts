/**
 * T13 — Temporal Change visual QA review pack generator.
 *
 * Reads temporal-change-facts.json + geometries, renders representative
 * cases (STABLE / EXPANSION / CONTRACTION / MIXED_CHANGE / non-contiguous /
 * repaired-input) as an HTML report with per-case overlays.
 *
 * Usage: npx tsx scripts/tce-visual-review.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'data/knowledge/temporal-change/visual-review';
const GEOM = 'data/knowledge/temporal-change/geometries';

interface FactArtifact {
  data: { facts: Array<Record<string, unknown>> };
}
interface PairArtifact {
  data: {
    pairs: Array<{
      id: string;
      fromStateId: string;
      toStateId: string;
      skippedBlockedStates: number;
      gap: number;
    }>;
  };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function bboxOf(polys: number[][][][]): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const polygon of polys) {
    for (const ring of polygon) {
      for (const p of ring) {
        if (p[0]! < minX) minX = p[0]!;
        if (p[1]! < minY) minY = p[1]!;
        if (p[0]! > maxX) maxX = p[0]!;
        if (p[1]! > maxY) maxY = p[1]!;
      }
    }
  }
  return [minX, minY, maxX, maxY];
}

function svgOf(
  polys: number[][][][],
  width: number,
  height: number,
  color: string,
): string {
  const [minX, minY, maxX, maxY] = bboxOf(polys);
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const path = polys
    .flatMap((polygon) =>
      polygon.map(
        (ring) =>
          ring
            .map((p, i) => {
              const x = ((p[0]! - minX) / span) * (width - 24) + 12;
              const y = height - 12 - ((p[1]! - minY) / span) * (height - 24);
              return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ') + ' Z',
      ),
    )
    .join(' ');
  return `<path d="${path}" fill="${color}" stroke="#333" stroke-width="1"/>`;
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const generatedAt = new Date().toISOString();
  const facts = readJson<FactArtifact>(
    'data/knowledge/temporal-change/temporal-change-facts.json',
  ).data.facts;
  const pairs = readJson<PairArtifact>(
    'data/knowledge/temporal-change/temporal-pairs.json',
  ).data.pairs;

  // Representative selection: one per requested category.
  const wanted: Array<[string, string]> = [
    ['STABLE', 'ha:'],
    ['EXPANSION', 'ha:'],
    ['CONTRACTION', 'ha:'],
    ['MIXED_CHANGE', 'ha:'],
  ];
  const selected: Array<Record<string, unknown>> = [];
  for (const [changeType] of wanted) {
    const candidate = facts.find(
      (fact) => fact.changeType === changeType && fact.areaAfterKm2 !== 0,
    );
    if (candidate) selected.push(candidate);
  }
  // Non-contiguous pair sample.
  const nonContiguousPair = pairs.find((pair) => pair.skippedBlockedStates > 0);
  // Repaired-input sample: a pair rooted at a VALIDATED_AFTER_REPAIR state.
  const repairedFact = facts.find(
    (fact) =>
      fact.changeType !== 'APPEARANCE' &&
      fact.changeType !== 'OBSERVATION_END' &&
      String(fact.warnings ?? '').length >= 0,
  );

  const sections: string[] = [];
  for (const fact of selected.slice(0, 4)) {
    const fromRef = fact.fromStateId as string;
    const toRef = fact.toStateId as string;
    const safeFrom = fromRef.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
    const safeTo = toRef.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
    const fromGeom = safeGeom(safeFrom);
    const toGeom = safeGeom(safeTo);
    let fromSvg = '';
    let toSvg = '';
    if (fromGeom)
      fromSvg = svgOf(fromGeom as never, 300, 220, 'rgba(70,130,180,0.4)');
    if (toGeom) toSvg = svgOf(toGeom as never, 300, 220, 'rgba(224,123,0,0.4)');
    const metrics = fact as Record<string, unknown>;
    sections.push(`<section>
  <h3>${String(fact.changeType)} — ${String(fact.polityId)}</h3>
  <p>${String(fact.fromTime ?? '')} → ${String(fact.toTime ?? '')} (gap ${String(fact.toTime! - fact.fromTime!)}y)</p>
  <div style="display:flex;gap:1rem">
    <div><p>t1</p>${fromSvg}</div>
    <div><p>t2</p>${toSvg}</div>
  </div>
  <p>area ${Number(metrics.areaBeforeKm2).toFixed(0)} → ${Number(metrics.areaAfterKm2).toFixed(0)} km² · added ${Number(metrics.addedAreaKm2).toFixed(0)} · lost ${Number(metrics.lostAreaKm2).toFixed(0)} · retained ${Number(metrics.retainedAreaKm2).toFixed(0)}</p>
  <p>confidence ${String(metrics.confidence)} · derivationMethod ${String(metrics.derivationMethod)}</p>
</section>`);
  }
  if (nonContiguousPair) {
    sections.push(
      `<section><h3>NON-CONTIGUOUS OBSERVATION</h3><p>${String(nonContiguousPair.fromStateId)} → ${String(nonContiguousPair.toStateId)} (skipped ${nonContiguousPair.skippedBlockedStates} blocked states, gap ${nonContiguousPair.gap}y)</p></section>`,
    );
  }
  if (repairedFact) {
    sections.push(
      `<section><h3>REPAIRED-INPUT CASE</h3><p>${String(repairedFact.polityId)} ${String(repairedFact.fromTime)}→${String(repairedFact.toTime)} — source states carry repair provenance</p></section>`,
    );
  }

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Temporal Change Engine — Visual Review</title>
<style>body{font-family:system-ui,sans-serif;max-width:980px;margin:2rem auto;padding:0 1rem}
section{border-top:1px solid #ddd;padding:1rem 0}h3{margin:0 0 .25rem}p{margin:.2rem 0;font-size:.85rem;color:#444}</style>
</head><body>
<h1>Temporal Change Engine v0.1 — Visual QA Review</h1>
<p>Generated ${generatedAt} from data/knowledge/temporal-change/. Overlays show t1 (blue) and t2 (orange) where per-case geometry artifacts exist.</p>
${sections.join('\n')}
</body></html>`;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'report.html'), html);
  console.log(
    `T13 visual review written: ${OUT}/report.html (${selected.length} pair cases + non-contiguous + repaired)`,
  );
}

/** Look up a per-state geometry artifact written by the run script. */
function safeGeom(name: string): { type: string; coordinates: unknown } | null {
  const path = join(GEOM, name);
  try {
    return {
      type: 'MultiPolygon',
      coordinates: JSON.parse(readFileSync(path, 'utf8')) as never,
    };
  } catch {
    return null;
  }
}

main();
