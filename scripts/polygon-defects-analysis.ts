/**
 * 327 Polygon Defects — Root Cause Analysis & Repair Plan (Gates P1–P10).
 *
 * READ-ONLY on all source data. Every repair candidate is evaluated
 * in-memory; nothing is written back into any GeoJSON.
 *
 * Usage: npx tsx scripts/polygon-defects-analysis.ts
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import polygonClipping, { type Geom } from 'polygon-clipping';
import type { EntityRegistry } from '../src/knowledge/types';
import type { FeatureCollection } from '../src/geojson/types';
import { normalizeFeatureCollection } from '../src/geojson/normalize';
import { trimThinOverlaps } from '../src/geojson/trimOverlaps';
import { nameKey } from '../src/knowledge/slug';
import { analyzeRingTopology } from '../src/validation/topology';
import type { RingTopology } from '../src/validation/topology';

const OUT = 'data/validation/polygon-defects';
const MAX_PARTS_FOR_OVERLAP_CHECK = 40;
const STAGE_AUDIT_SAMPLE = 16;

interface TriageArtifact {
  data: {
    records: Array<{
      file: string;
      year: number;
      featureIndex: number;
      name: string | null;
      warningCode: string;
      triage: string;
      reason: string;
      vertexCount: number;
      ringCount: number;
      intersectionAt: [number, number] | null;
    }>;
  };
}

type RawPolygons = number[][][];

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT, name),
    JSON.stringify({ version: 1, generatedAt, data }, null, 2),
  );
}

function polygonsOf(geometry: {
  type: string;
  coordinates: unknown;
}): RawPolygons {
  return geometry.type === 'MultiPolygon'
    ? (geometry.coordinates as RawPolygons)
    : [geometry.coordinates as number[][][]];
}

function ringArea(ring: number[][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!;
  }
  return Math.abs(sum) / 2;
}

function geometryArea(polygons: RawPolygons): number {
  let area = 0;
  for (const polygon of polygons) {
    if (polygon.length === 0) continue;
    let outer = ringArea(polygon[0]!);
    for (let r = 1; r < polygon.length; r += 1) outer -= ringArea(polygon[r]!);
    area += Math.abs(outer);
  }
  return area;
}

function geometryBbox(
  polygons: RawPolygons,
): [number, number, number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let seen = false;
  for (const polygon of polygons) {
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
  return seen ? [minX, minY, maxX, maxY] : null;
}

function vertexCount(polygons: RawPolygons): number {
  let count = 0;
  for (const polygon of polygons)
    for (const ring of polygon) count += ring.length;
  return count;
}

/** Area-weighted centroid over outer rings (planar approximation). */
function geometryCentroid(polygons: RawPolygons): [number, number] | null {
  let totalArea = 0;
  let cx = 0;
  let cy = 0;
  for (const polygon of polygons) {
    if (polygon.length === 0) continue;
    const ring = polygon[0]!;
    let a = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i < ring.length - 1; i += 1) {
      const cross =
        ring[i]![0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * ring[i]![1]!;
      a += cross;
      x += (ring[i]![0]! + ring[i + 1]![0]!) * cross;
      y += (ring[i]![1]! + ring[i + 1]![1]!) * cross;
    }
    a /= 2;
    if (Math.abs(a) < 1e-15) continue;
    cx += (x / (6 * a)) * Math.abs(a);
    cy += (y / (6 * a)) * Math.abs(a);
    totalArea += Math.abs(a);
  }
  if (totalArea === 0) return null;
  return [cx / totalArea, cy / totalArea];
}

function countVerticesOf(polygons: RawPolygons): number {
  let n = 0;
  for (const polygon of polygons) for (const ring of polygon) n += ring.length;
  return n;
}

interface DefectRecord {
  feature_id: string;
  feature_index: number;
  source_file: string;
  year: number;
  entity_id: string | null;
  NAME: string | null;
  geometry_type: string;
  part_count: number;
  vertex_count: number;
  bbox: [number, number, number, number] | null;
  centroid: [number, number] | null;
  area_deg2: number;
  defect_kind: string;
  defect_ring_index: number;
  defect_part_index: number;
  topology_location: [number, number] | null;
  multipolygon_parts_overlap: boolean;
  triangle_artifact_suspected: boolean;
  qa_status: string;
}

interface RawComparison {
  feature_id: string;
  raw_candidates_same_name: number;
  raw_defective_candidates: number;
  classification: string;
  raw_vertex_counts: number[];
  current_vertex_count: number;
  detail: string;
}

interface RepairMetrics {
  feature_id: string;
  topology_valid_after: boolean;
  area_before: number;
  area_after: number;
  area_delta_pct: number;
  part_count_before: number;
  part_count_after: number;
  centroid_shift_deg: number;
  bbox_change_deg: number;
  vertex_count_change: number;
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.round((p / 100) * (sorted.length - 1))),
  );
  return sorted[idx]!;
}

function classifyRepairCandidate(
  metrics: RepairMetrics,
  thresholds: {
    areaDeltaPct: number;
    centroidShiftDeg: number;
    bboxChangeDeg: number;
  },
): string {
  if (!metrics.topology_valid_after) return 'DO_NOT_REPAIR_AUTOMATICALLY';
  if (
    metrics.islands_lost > 0 ||
    metrics.part_count_after < metrics.part_count_before
  ) {
    return 'MANUAL_REVIEW_REQUIRED';
  }
  if (
    Math.abs(metrics.area_delta_pct) <= thresholds.areaDeltaPct &&
    metrics.centroid_shift_deg <= thresholds.centroidShiftDeg &&
    metrics.bbox_change_deg <= thresholds.bboxChangeDeg
  ) {
    return 'SAFE_AUTO_REPAIR_CANDIDATE';
  }
  return 'SEMI_AUTOMATIC_REPAIR';
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(OUT, 'visual-review'), { recursive: true });
  const generatedAt = new Date().toISOString();

  const registry = readJson<EntityRegistry>('data/entities.json');
  const nameKeyToEntity = new Map<string, string>();
  for (const entity of registry.entities) {
    nameKeyToEntity.set(nameKey(entity.name), entity.entityId);
    for (const spelling of entity.sourceFeatureNames) {
      if (!nameKeyToEntity.has(nameKey(spelling)))
        nameKeyToEntity.set(nameKey(spelling), entity.entityId);
    }
  }

  const triage = readJson<TriageArtifact>(
    'data/validation/remediation/geometry-triage.json',
  ).data;
  const defects = triage.records.filter(
    (r) => r.triage === 'CONFIRMED_TOPOLOGY_DEFECT',
  );
  console.log(`P1 reproducing ${defects.length} confirmed defects...`);

  // --- P1/P2: inventory + exact classification.
  const byFile = new Map<string, typeof defects>();
  for (const record of defects) {
    const list = byFile.get(record.file) ?? [];
    list.push(record);
    byFile.set(record.file, list);
  }

  const inventory: DefectRecord[] = [];
  for (const [file, records] of [...byFile.entries()].sort()) {
    const collection = readJson<FeatureCollection>(join('data', file));
    for (const record of records) {
      const feature = collection.features[record.featureIndex];
      const geometry = feature?.geometry;
      if (!geometry) continue;
      const polygons = polygonsOf(geometry);
      const name =
        typeof feature.properties.NAME === 'string'
          ? feature.properties.NAME
          : null;

      // Exact per-ring classification.
      let defectKind = 'UNKNOWN';
      let location: [number, number] | null = null;
      let defectPart = -1;
      let defectRing = -1;
      for (let p = 0; p < polygons.length && defectKind === 'UNKNOWN'; p += 1) {
        for (let r = 0; r < polygons[p]!.length; r += 1) {
          const topology: RingTopology = analyzeRingTopology(polygons[p]![r]!);
          if (topology.selfIntersects) {
            defectKind = topology.defectKind ?? 'UNKNOWN';
            location = topology.intersectionAt;
            defectPart = p;
            defectRing = r;
            break;
          }
        }
      }

      // Triangle-artifact suspicion: tiny defective part with very few
      // points or a needle-like fill ratio.
      let triangleSuspect = false;
      if (defectPart >= 0) {
        const part = polygons[defectPart]!;
        const distinctPoints = new Set(part[0]?.map((p) => `${p[0]},${p[1]}`))
          .size;
        const partBboxArea = (() => {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const ring of part) {
            for (const p of ring) {
              if (p[0]! < minX) minX = p[0]!;
              if (p[1]! < minY) minY = p[1]!;
              if (p[0]! > maxX) maxX = p[0]!;
              if (p[1]! > maxY) maxY = p[1]!;
            }
          }
          return (maxX - minX) * (maxY - minY);
        })();
        const fill = partBboxArea > 0 ? ringArea(part[0]!) / partBboxArea : 1;
        triangleSuspect = distinctPoints <= 4 || fill < 0.2;
      }

      // Multipolygon part overlap (bounded).
      let partsOverlap = false;
      if (
        polygons.length > 1 &&
        polygons.length <= MAX_PARTS_FOR_OVERLAP_CHECK
      ) {
        try {
          for (let i = 0; i < polygons.length && !partsOverlap; i += 1) {
            for (let j = i + 1; j < polygons.length; j += 1) {
              const inter = polygonClipping.intersection(
                {
                  type: 'MultiPolygon',
                  coordinates: [polygons[i]!],
                } as unknown as Geom,
                {
                  type: 'MultiPolygon',
                  coordinates: [polygons[j]!],
                } as unknown as Geom,
              );
              if (Array.isArray(inter) && inter.length > 0) {
                partsOverlap = true;
                break;
              }
            }
          }
        } catch {
          // overlap check is best-effort
        }
      }

      inventory.push({
        feature_id: `${file}#features[${record.featureIndex}]`,
        source_file: file,
        feature_index: record.featureIndex,
        year: record.year,
        entity_id: name ? (nameKeyToEntity.get(nameKey(name)) ?? null) : null,
        NAME: name,
        geometry_type: geometry.type,
        part_count: polygons.length,
        vertex_count: vertexCount(polygons),
        bbox: geometryBbox(polygons),
        centroid: geometryCentroid(polygons),
        area_deg2: geometryArea(polygons),
        defect_kind: defectKind,
        defect_ring_index: defectRing,
        defect_part_index: defectPart,
        topology_location: location,
        multipolygon_parts_overlap: partsOverlap,
        triangle_artifact_suspected: triangleSuspect,
        qa_status: 'CONFIRMED_TOPOLOGY_DEFECT',
      });
    }
  }
  writeArtifact('defect-inventory.json', generatedAt, {
    expected: defects.length,
    reproduced: inventory.length,
    records: inventory,
  });
  console.log(`P1 reproduced ${inventory.length}/${defects.length}`);

  // --- P2: classification counts.
  const kindCounts: Record<string, number> = {};
  for (const record of inventory) {
    kindCounts[record.defect_kind] = (kindCounts[record.defect_kind] ?? 0) + 1;
  }
  const triangleCount = inventory.filter(
    (r) => r.triangle_artifact_suspected,
  ).length;
  const overlapCount = inventory.filter(
    (r) => r.multipolygon_parts_overlap,
  ).length;
  writeArtifact('defect-classification.json', generatedAt, {
    counts: {
      ...kindCounts,
      TRIANGLE_ARTIFACT_SUSPECTED: triangleCount,
      OVERLAPPING_MULTIPOLYGON_PARTS: overlapCount,
    },
    triangle_artifact_suspected: inventory
      .filter((r) => r.triangle_artifact_suspected)
      .map((r) => r.feature_id),
    overlapping_parts: inventory
      .filter((r) => r.multipolygon_parts_overlap)
      .map((r) => r.feature_id),
  });
  console.log(
    `P2 kinds: ${JSON.stringify(kindCounts)}, triangle-suspect ${triangleCount}, part-overlap ${overlapCount}`,
  );

  // --- P3: clusters (file, defect kind) + entity clusters.
  const clusterKey = (record: DefectRecord): string =>
    `${record.source_file}|${record.defect_kind}`;
  const clusterMap = new Map<string, DefectRecord[]>();
  for (const record of inventory) {
    const list = clusterMap.get(clusterKey(record)) ?? [];
    list.push(record);
    clusterMap.set(clusterKey(record), list);
  }
  const clusters = [...clusterMap.entries()]
    .map(([key, members]) => {
      const [file, kind] = key.split('|');
      return {
        cluster_id: key,
        file,
        defect_kind: kind,
        count: members.length,
        representative: members
          .toSorted((a, b) => b.area_deg2 - a.area_deg2)
          .slice(0, 3)
          .map((m) => m.feature_id),
        entities: [
          ...new Set(members.map((m) => m.entity_id ?? 'unnamed')),
        ].slice(0, 10),
      };
    })
    .sort((a, b) => b.count - a.count);
  writeArtifact('defect-clusters.json', generatedAt, { clusters });
  console.log(
    `P3 clusters: ${clusters.length} (top: ${clusters[0]?.cluster_id}=${clusters[0]?.count})`,
  );

  // --- P4: raw vs current comparison (match by normalized NAME).
  const rawComparisons: RawComparison[] = [];
  const rawDefectByFeature = new Map<string, boolean>();
  for (const [file, records] of [...byFile.entries()].sort()) {
    const rawPath = join('data/raw', file);
    if (!existsSync(rawPath)) {
      for (const record of records) {
        rawComparisons.push({
          feature_id: `${file}#features[${record.featureIndex}]`,
          raw_candidates_same_name: 0,
          raw_defective_candidates: 0,
          classification: 'NO_RAW_COMPARISON_AVAILABLE',
          raw_vertex_counts: [],
          current_vertex_count: 0,
          detail: 'raw slice file missing',
        });
      }
      continue;
    }
    const rawCollection = readJson<FeatureCollection>(rawPath);
    const rawByName = new Map<string, FeatureCollection['features']>();
    for (const feature of rawCollection.features) {
      const name = feature.properties.NAME;
      if (typeof name !== 'string') continue;
      const list = rawByName.get(nameKey(name)) ?? [];
      list.push(feature);
      rawByName.set(nameKey(name), list);
    }
    const currentCollection = readJson<FeatureCollection>(join('data', file));
    for (const record of records) {
      const currentFeature = currentCollection.features[record.featureIndex];
      const name =
        typeof currentFeature?.properties.NAME === 'string'
          ? currentFeature.properties.NAME
          : null;
      const candidates = name ? (rawByName.get(nameKey(name)) ?? []) : [];
      let defectiveCandidates = 0;
      const rawVertexCounts: number[] = [];
      for (const candidate of candidates) {
        const polygons = polygonsOf(candidate.geometry);
        rawVertexCounts.push(vertexCount(polygons));
        let defective = false;
        for (const polygon of polygons) {
          for (const ring of polygon) {
            if (analyzeRingTopology(ring).selfIntersects) {
              defective = true;
              break;
            }
          }
          if (defective) break;
        }
        if (defective) defectiveCandidates += 1;
      }
      const featureId = `${file}#features[${record.featureIndex}]`;
      const classification =
        candidates.length === 0
          ? 'NO_RAW_COMPARISON_AVAILABLE'
          : defectiveCandidates > 0
            ? 'RAW_SOURCE_DEFECT'
            : 'PIPELINE_INTRODUCED_DEFECT';
      rawDefectByFeature.set(featureId, defectiveCandidates > 0);
      rawComparisons.push({
        feature_id: featureId,
        raw_candidates_same_name: candidates.length,
        raw_defective_candidates: defectiveCandidates,
        classification,
        raw_vertex_counts: rawVertexCounts.slice(0, 10),
        current_vertex_count: currentFeature
          ? vertexCount(polygonsOf(currentFeature.geometry))
          : 0,
        detail:
          candidates.length === 0
            ? 'no same-NAME raw feature'
            : `${defectiveCandidates}/${candidates.length} raw same-NAME features defective`,
      });
    }
  }
  writeArtifact('raw-vs-current-analysis.json', generatedAt, {
    records: rawComparisons,
  });
  const rawCauseCounts = countByValue(
    rawComparisons.map((r) => r.classification),
  );
  console.log(`P4 raw-vs-current: ${JSON.stringify(rawCauseCounts)}`);

  // --- P5: pipeline stage audit on representative defects.
  const stageAudit: Array<Record<string, unknown>> = [];
  const seenStageFiles = new Set<string>();
  const stageCandidates = inventory.filter(
    (r) => r.entity_id !== null || r.NAME !== null,
  );
  for (const record of stageCandidates) {
    if (stageAudit.length >= STAGE_AUDIT_SAMPLE) break;
    if (seenStageFiles.has(record.source_file)) continue;
    seenStageFiles.add(record.source_file);
    const rawPath = join('data/raw', record.source_file);
    if (!existsSync(rawPath)) continue;
    const raw = readJson<FeatureCollection>(rawPath);
    const normalized = normalizeFeatureCollection(raw);
    const trimmed = trimThinOverlaps(normalized.collection);

    const locate = (
      collection: FeatureCollection,
    ): { found: boolean; defective: boolean; index: number } => {
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < collection.features.length; i += 1) {
        const f = collection.features[i]!;
        const fname = f.properties.NAME;
        if (
          typeof fname !== 'string' ||
          !record.NAME ||
          nameKey(fname) !== nameKey(record.NAME)
        )
          continue;
        const c = geometryCentroid(polygonsOf(f.geometry));
        const dist =
          c && record.centroid
            ? Math.hypot(c[0] - record.centroid[0], c[1] - record.centroid[1])
            : Infinity;
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }
      if (best < 0 || bestDist > 2)
        return { found: false, defective: false, index: -1 };
      let defective = false;
      for (const polygon of polygonsOf(collection.features[best]!.geometry)) {
        for (const ring of polygon) {
          if (analyzeRingTopology(ring).selfIntersects) {
            defective = true;
            break;
          }
        }
        if (defective) break;
      }
      return { found: true, defective, index: best };
    };

    const afterRaw = locate(raw);
    const afterNormalize = locate({
      type: 'FeatureCollection',
      features: normalized.collection.features,
    });
    const afterTrim = locate(trimmed.collection);
    const firstBad = !afterRaw.found
      ? 'STAGE_NOT_LOCATED'
      : afterRaw.defective
        ? 'RAW_IMPORT'
        : afterNormalize.defective
          ? 'AFTER_NORMALIZE'
          : afterTrim.defective
            ? 'AFTER_TRIM_OVERLAPS'
            : 'NOT_REPRODUCED_IN_STAGES';
    stageAudit.push({
      feature_id: record.feature_id,
      name: record.NAME,
      raw: afterRaw,
      after_normalize: afterNormalize,
      after_trim: afterTrim,
      defect_first_appears_at: firstBad,
    });
  }
  writeArtifact('pipeline-root-cause.json', generatedAt, {
    note: 'Stage audit: raw -> normalizeFeatureCollection -> trimThinOverlaps (= prepare-data.ts pipeline).',
    sample: stageAudit,
  });
  const stageCounts = countByValue(
    stageAudit.map((s) => String(s.defect_first_appears_at)),
  );
  console.log(`P5 stage audit: ${JSON.stringify(stageCounts)}`);

  // --- P7: repair candidate metrics (in-memory union-normalize = MakeValid proxy).
  const currentByFile = new Map<string, FeatureCollection>();
  const repairMetrics: RepairMetrics[] = [];
  for (const record of inventory) {
    let collection = currentByFile.get(record.source_file);
    if (!collection) {
      collection = readJson<FeatureCollection>(
        join('data', record.source_file),
      );
      currentByFile.set(record.source_file, collection);
    }
    const feature = collection.features[record.feature_index];
    if (!feature) continue;
    const polygons = polygonsOf(feature.geometry);
    const areaBefore = geometryArea(polygons);
    const centroidBefore = geometryCentroid(polygons);
    const bboxBefore = geometryBbox(polygons);
    let metrics: RepairMetrics;
    try {
      const unionResult = polygonClipping.union(polygons as unknown as Geom);
      const repaired = unionResult as unknown as RawPolygons;
      let validAfter = true;
      for (const polygon of repaired) {
        for (const ring of polygon) {
          if (analyzeRingTopology(ring).selfIntersects) validAfter = false;
        }
      }
      const centroidAfter = geometryCentroid(repaired);
      const bboxAfter = geometryBbox(repaired);
      const areaAfter = geometryArea(repaired);
      metrics = {
        feature_id: record.feature_id,
        topology_valid_after: validAfter,
        area_before: areaBefore,
        area_after: areaAfter,
        area_delta_pct:
          areaBefore > 0 ? ((areaAfter - areaBefore) / areaBefore) * 100 : 0,
        part_count_before: polygons.length,
        part_count_after: repaired.length,
        islands_lost: Math.max(0, polygons.length - repaired.length),
        centroid_shift_deg:
          centroidBefore && centroidAfter
            ? Math.hypot(
                centroidAfter[0] - centroidBefore[0],
                centroidAfter[1] - centroidBefore[1],
              )
            : 0,
        bbox_change_deg:
          bboxBefore && bboxAfter
            ? Math.max(
                Math.abs(bboxAfter[0] - bboxBefore[0]),
                Math.abs(bboxAfter[1] - bboxBefore[1]),
                Math.abs(bboxAfter[2] - bboxBefore[2]),
                Math.abs(bboxAfter[3] - bboxBefore[3]),
              )
            : 0,
        vertex_count_change: countVerticesOf(repaired) - vertexCount(polygons),
      };
    } catch {
      metrics = {
        feature_id: record.feature_id,
        topology_valid_after: false,
        area_before: areaBefore,
        area_after: 0,
        area_delta_pct: 0,
        part_count_before: polygons.length,
        part_count_after: 0,
        islands_lost: polygons.length,
        centroid_shift_deg: 0,
        bbox_change_deg: 0,
        vertex_count_change: 0,
      };
    }
    repairMetrics.push(metrics);
  }

  // --- P8: acceptance thresholds from the measured distribution.
  const absDeltas = repairMetrics
    .map((m) => Math.abs(m.area_delta_pct))
    .sort((a, b) => a - b);
  const centroidShifts = repairMetrics
    .map((m) => m.centroid_shift_deg)
    .sort((a, b) => a - b);
  const bboxChanges = repairMetrics
    .map((m) => m.bbox_change_deg)
    .sort((a, b) => a - b);
  const thresholds = {
    basis:
      'derived from the measured distribution of the 327 union-repair candidates (P8: no invented numbers)',
    areaDeltaPctP75: percentile(absDeltas, 75) ?? 1,
    centroidShiftDegP75: percentile(centroidShifts, 75) ?? 0.5,
    bboxChangeDegP75: percentile(bboxChanges, 75) ?? 0.5,
    areaDeltaPctP90: percentile(absDeltas, 90) ?? 2,
    centroidShiftDegP90: percentile(centroidShifts, 90) ?? 1,
    bboxChangeDegP90: percentile(bboxChanges, 90) ?? 1,
  };
  writeArtifact('repair-metrics.json', generatedAt, {
    thresholds,
    metrics: repairMetrics,
  });

  const candidates = repairMetrics.map((m) => ({
    feature_id: m.feature_id,
    candidate:
      'UNION_NORMALIZE (polygon-clipping union; MakeValid-proxy, split-at-intersections semantics)',
    classification: classifyRepairCandidate(m, {
      areaDeltaPct: thresholds.areaDeltaPctP75,
      centroidShiftDeg: thresholds.centroidShiftDegP75,
      bboxChangeDeg: thresholds.bboxChangeDegP75,
    }),
    ...m,
  }));
  writeArtifact('repair-candidates.json', generatedAt, {
    note: 'buffer(0) intentionally not used; union() is the MakeValid-proxy candidate. Metrics measured, not asserted.',
    thresholds,
    counts: countByValue(candidates.map((c) => c.classification)),
    candidates,
  });
  console.log(
    `P7 repair candidates: ${JSON.stringify(countByValue(candidates.map((c) => c.classification)))}`,
  );

  // --- P10: strategy assignment.
  const strategy = inventory.map((record) => {
    const featureId = record.feature_id;
    const rawClass =
      rawComparisons.find((r) => r.feature_id === featureId)?.classification ??
      'NO_RAW_COMPARISON_AVAILABLE';
    const candidate = candidates.find((c) => c.feature_id === featureId);
    let strategyCode: string;
    if (rawClass === 'PIPELINE_INTRODUCED_DEFECT') {
      strategyCode = 'STRATEGY_A_PIPELINE_FIX_AND_REGENERATE';
    } else if (
      rawClass === 'RAW_SOURCE_DEFECT' &&
      candidate?.classification === 'SAFE_AUTO_REPAIR_CANDIDATE'
    ) {
      strategyCode = 'STRATEGY_B_SAFE_AUTOMATIC_REPAIR';
    } else if (rawClass === 'RAW_SOURCE_DEFECT') {
      strategyCode = record.NAME
        ? 'STRATEGY_C_SEMI_AUTOMATIC_PLUS_REVIEW'
        : 'STRATEGY_E_KEEP_QUARANTINED';
    } else if (rawClass === 'NO_RAW_COMPARISON_AVAILABLE' && record.NAME) {
      strategyCode = 'STRATEGY_C_SEMI_AUTOMATIC_PLUS_REVIEW';
    } else {
      strategyCode = 'STRATEGY_E_KEEP_QUARANTINED';
    }
    return {
      feature_id: featureId,
      raw_classification: rawClass,
      repair_classification: candidate?.classification ?? 'NONE',
      strategy: strategyCode,
    };
  });
  const strategyCounts = countByValue(strategy.map((s) => s.strategy));
  writeArtifact('repair-strategy.json', generatedAt, {
    counts: strategyCounts,
    assignments: strategy,
  });
  writeArtifact('manual-review-queue.json', generatedAt, {
    items: strategy
      .filter(
        (s) =>
          s.strategy === 'STRATEGY_C_SEMI_AUTOMATIC_PLUS_REVIEW' ||
          s.strategy === 'STRATEGY_E_KEEP_QUARANTINED',
      )
      .map((s) => ({
        feature_id: s.feature_id,
        strategy: s.strategy,
        reason: 'not safe for automatic repair',
      })),
  });
  console.log(`P10 strategies: ${JSON.stringify(strategyCounts)}`);

  // --- P6: visual review pack.
  const byArea = [...inventory].sort((a, b) => b.area_deg2 - a.area_deg2);
  const selected = new Set<string>();
  const push = (id: string): void => selected.add(id);
  byArea.slice(0, 5).forEach((r) => push(r.feature_id));
  byArea.slice(-5).forEach((r) => push(r.feature_id));
  for (const cluster of clusters.slice(0, 6))
    cluster.representative.forEach(push);
  inventory
    .filter((r) => r.triangle_artifact_suspected)
    .slice(0, 5)
    .forEach((r) => push(r.feature_id));
  const selectedRecords = [...selected]
    .map((id) => inventory.find((r) => r.feature_id === id))
    .filter((r): r is DefectRecord => r !== undefined);
  const unionByFeature = new Map(repairMetrics.map((m) => [m.feature_id, m]));
  renderVisualReview(
    selectedRecords,
    unionByFeature,
    currentByFile,
    generatedAt,
  );

  // --- stats.
  writeArtifact('stats.json', generatedAt, {
    total: defects.length,
    reproduced: inventory.length,
    defectKinds: kindCounts,
    triangleArtifactSuspected: triangleCount,
    overlappingMultipolygonParts: overlapCount,
    rootCause: rawCauseCounts,
    pipelineStages: stageCounts,
    repairCandidates: countByValue(candidates.map((c) => c.classification)),
    strategies: strategyCounts,
    thresholds,
    derivationQuarantine: {
      display_allowed: true,
      derivation_allowed: false,
      reason: 'CONFIRMED_TOPOLOGY_DEFECT',
    },
  });
  console.log('stats.json written');
}

function countByValue<T extends string>(values: T[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

// ---------------------------------------------------------------------------
// Gate P6 — visual review pack (single self-contained HTML with inline SVGs)
// ---------------------------------------------------------------------------

function renderSvgPath(
  polygons: RawPolygons,
  project: (p: number[]) => [number, number],
): string {
  const paths: string[] = [];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const d = ring
        .map(
          (p, i) =>
            `${i === 0 ? 'M' : 'L'}${project(p)[0].toFixed(1)},${project(p)[1].toFixed(1)}`,
        )
        .join(' ');
      paths.push(`${d} Z`);
    }
  }
  return paths.join(' ');
}

function renderVisualReview(
  records: DefectRecord[],
  unionByFeature: Map<string, RepairMetrics>,
  currentByFile: Map<string, FeatureCollection>,
  generatedAt: string,
): void {
  const sections: string[] = [];
  const width = 420;
  const height = 420;
  for (const record of records) {
    const collection = currentByFile.get(record.source_file);
    const feature = collection?.features[record.feature_index];
    if (!feature) continue;
    const polygons = polygonsOf(feature.geometry);
    const bbox = geometryBbox(polygons);
    if (!bbox) continue;
    const spanX = Math.max(bbox[2] - bbox[0], 1e-6);
    const spanY = Math.max(bbox[3] - bbox[1], 1e-6);
    const span = Math.max(spanX, spanY);
    const project = (p: number[]): [number, number] => [
      ((p[0] - bbox[0]) / span) * (width - 40) + 20,
      height - 20 - ((p[1] - bbox[1]) / span) * (height - 40),
    ];
    const path = renderSvgPath(polygons, project);
    const marker = record.topology_location
      ? (() => {
          const [mx, my] = project(record.topology_location);
          return `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5" fill="none" stroke="red" stroke-width="2.5"/><circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="1.8" fill="red"/>`;
        })()
      : '';
    const metrics = unionByFeature.get(record.feature_id);
    const repairNote = metrics
      ? `union-repair: valid=${metrics.topology_valid_after}, Δarea=${metrics.area_delta_pct.toFixed(2)}%, parts ${metrics.part_count_before}→${metrics.part_count_after}`
      : 'no repair candidate';
    sections.push(`<section>
  <h3>${record.feature_id} — ${record.NAME ?? '(unnamed)'}</h3>
  <p>year ${record.year} · kind ${record.defect_kind} · parts ${record.part_count} · vertices ${record.vertex_count} · area ${record.area_deg2.toExponential(2)}°²${record.triangle_artifact_suspected ? ' · <strong>TRIANGLE-ARTIFACT SUSPECT</strong>' : ''}</p>
  <svg width="${width}" height="${height}" style="background:#f4f4f4;border:1px solid #ccc">
    <path d="${path}" fill="rgba(70,130,180,0.35)" stroke="#2c5d8f" stroke-width="1"/>
    ${marker}
  </svg>
  <p>${repairNote}</p>
</section>`);
  }
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Polygon Defects — Visual Review Pack</title>
<style>body{font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem}
section{border-top:1px solid #ddd;padding:1rem 0}h3{margin:0 0 .25rem}p{margin:.25rem 0;font-size:.85rem;color:#444}</style>
</head><body>
<h1>Polygon Defects — Representative Visual Review Pack</h1>
<p>Generated ${generatedAt} · ${sections.length} representative cases (largest/smallest areas, per-cluster representatives, triangle-artifact suspects).<br>
Red marker = exact topology defect coordinate. Current production geometry — <strong>not</strong> modified.</p>
${sections.join('\n')}
</body></html>`;
  writeFileSync(join(OUT, 'visual-review', 'report.html'), html);
  console.log(
    `P6 visual review: visual-review/report.html (${sections.length} cases)`,
  );
}

main();
