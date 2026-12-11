/**
 * Gate 7 — Knowledge Graph validation script.
 *
 * Validates the generated artifacts in data/kg/ and prints the issue report.
 * Exits non-zero when errors exist, so CI/build can fail fast.
 *
 * Usage: npx tsx scripts/validate-kg.ts
 */
import { readFileSync } from 'node:fs';
import type { KnowledgeGraph } from '../src/kg/types';
import { validateGraph } from '../src/kg/validators';

interface GraphArtifact {
  version: 1;
  generatedAt: string;
  nodes?: unknown[];
  edges?: unknown[];
}

function main(): void {
  const nodes =
    (JSON.parse(readFileSync('data/kg/nodes.json', 'utf8')) as GraphArtifact)
      .nodes ?? [];
  const edges =
    (JSON.parse(readFileSync('data/kg/edges.json', 'utf8')) as GraphArtifact)
      .edges ?? [];
  const graph: KnowledgeGraph = {
    nodes: nodes as KnowledgeGraph['nodes'],
    edges: edges as KnowledgeGraph['edges'],
  };

  const result = validateGraph(graph);
  const { errors, warnings } = result;

  console.log(`nodes: ${graph.nodes.length}, edges: ${graph.edges.length}`);
  console.log(`validation errors: ${errors.length}`);
  for (const issue of errors.slice(0, 50)) {
    console.error(`  [${issue.code}] ${issue.message}`);
  }
  console.log(`validation warnings: ${warnings.length}`);
  for (const issue of warnings.slice(0, 20)) {
    console.warn(`  [${issue.code}] ${issue.message}`);
  }
  if (!result.ok) process.exit(1);
  console.log('validation PASS');
}

main();
