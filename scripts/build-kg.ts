/**
 * Gate 6 — Knowledge Graph build script.
 *
 * Consumes only existing artifacts:
 *   data/entities.json (Entity Registry)
 *   data/knowledge/entities-knowledge.json (Wikidata/Wikipedia knowledge)
 *   data/years.json + data/world_*.geojson (normalized polygon slices)
 *
 * Writes data/kg/nodes.json, data/kg/edges.json, data/kg/stats.json.
 * Polygon files are read-only; geometries are referenced, never copied.
 *
 * Usage: npx tsx scripts/build-kg.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildKnowledgeGraph } from '../src/kg/builder';
import type { SliceInput } from '../src/kg/transforms/spatialStates';
import type { EntityRegistry, KnowledgeRegistry } from '../src/knowledge/types';
import type { FeatureCollection } from '../src/geojson/types';

interface YearEntry {
  year: number;
  file: string;
  label: string;
}

interface GraphArtifact<T> {
  version: 1;
  generatedAt: string;
  data: T;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function main(): void {
  const registry = readJson<EntityRegistry>('data/entities.json');
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );
  const years = readJson<YearEntry[]>('data/years.json');

  // Minimal feature descriptors only — NAME + geometry type per index.
  const slices: SliceInput[] = years.map(({ year, file }) => {
    const collection = readJson<FeatureCollection>(join('data', file));
    return {
      year,
      file,
      features: collection.features.map((feature, index) => ({
        index,
        name:
          typeof feature.properties.NAME === 'string'
            ? feature.properties.NAME
            : null,
        geometryType: feature.geometry.type,
      })),
    };
  });

  const result = buildKnowledgeGraph({ registry, knowledge, slices });
  const { graph, stats, notes } = result;

  mkdirSync('data/kg', { recursive: true });
  writeFileSync(
    'data/kg/nodes.json',
    JSON.stringify(
      {
        version: 1,
        generatedAt: stats.generatedAt,
        nodes: graph.nodes,
      } satisfies GraphArtifact<typeof graph.nodes>,
      null,
      2,
    ),
  );
  writeFileSync(
    'data/kg/edges.json',
    JSON.stringify(
      {
        version: 1,
        generatedAt: stats.generatedAt,
        edges: graph.edges,
      } satisfies GraphArtifact<typeof graph.edges>,
      null,
      2,
    ),
  );
  writeFileSync(
    'data/kg/stats.json',
    JSON.stringify(
      { version: 1, generatedAt: stats.generatedAt, stats, notes },
      null,
      2,
    ),
  );

  console.log(`nodes: ${stats.totalNodes}`);
  for (const [type, count] of Object.entries(stats.nodesByType)) {
    console.log(`  ${type}: ${count}`);
  }
  console.log(`edges: ${stats.totalEdges}`);
  for (const [type, count] of Object.entries(stats.edgesByType)) {
    console.log(`  ${type}: ${count}`);
  }
  console.log(
    `asserted: ${stats.assertedEdges}, derived: ${stats.derivedEdges}`,
  );
  console.log(
    `unnamed features skipped: ${notes.unnamedFeatures}, unresolved names: ${notes.unresolvedNames}, skipped references: ${notes.skippedReferences}, role collisions: ${notes.roleCollisions}`,
  );
  if (notes.duplicateNodeIds.length > 0) {
    console.warn(
      `duplicate node ids (first occurrence kept): ${notes.duplicateNodeIds.length}`,
    );
  }
  if (notes.duplicateEdgeKeys.length > 0) {
    console.warn(
      `duplicate edge triples dropped: ${notes.duplicateEdgeKeys.length}`,
    );
  }
  if (notes.selfLoopKeys.length > 0) {
    console.warn(`self-loops dropped: ${notes.selfLoopKeys.length}`);
  }
  console.log(
    `validation: ${stats.validationErrors} errors, ${stats.validationWarnings} warnings`,
  );
}

main();
