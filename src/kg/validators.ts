/**
 * Gate 7 — Graph validation (Work Order: KG v0.1).
 *
 * Pure checks over the finished graph. Errors mean the artifact must not be
 * consumed; warnings are reported but non-blocking.
 */
import type { KGNode, KnowledgeGraph } from './types';
import { EDGE_TYPES, NODE_TYPES } from './ontology';

export type TemporalNumber = number | string | null | undefined;

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface ValidationResult {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  ok: boolean;
}

const NODE_TYPE_SET = new Set<string>(NODE_TYPES);
const EDGE_TYPE_SET = new Set<string>(EDGE_TYPES);

function numericYear(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

/** Time values must not form an invalid range (from > to). */
function hasInvalidRange(validFrom: unknown, validTo: unknown): boolean {
  const from = numericYear(validFrom);
  const to = numericYear(validTo);
  return from !== null && to !== null && from > to;
}

export function validateNode(node: KGNode): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!node.id || node.id.length === 0) {
    issues.push({
      severity: 'error',
      code: 'empty_node_id',
      message: 'node with empty id',
    });
  }
  if (NODE_TYPE_SET.size > 0 && !NODE_TYPE_SET.has(node.type)) {
    issues.push({
      severity: 'error',
      code: 'invalid_node_type',
      message: `${node.id}: invalid node type "${node.type}"`,
    });
  }
  if (typeof node.label !== 'string' || node.label.trim().length === 0) {
    issues.push({
      severity: 'error',
      code: 'empty_label',
      message: `${node.id}: empty label`,
    });
  }
  for (const provenance of node.provenance ?? []) {
    if (
      provenance.source !== 'historyatlas' &&
      provenance.source !== 'wikidata' &&
      provenance.source !== 'wikipedia'
    ) {
      issues.push({
        severity: 'error',
        code: 'invalid_provenance_source',
        message: `${node.id}: provenance source "${String(provenance.source)}"`,
      });
    }
  }
  return issues;
}

export function validateGraph(graph: KnowledgeGraph): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const nodeIds = new Set<string>();
  const edgeKeys = new Set<string>();
  for (const node of graph.nodes) {
    if (nodeIds.has(node.id)) {
      errors.push({
        severity: 'error',
        code: 'duplicate_node_id',
        message: node.id,
      });
      continue;
    }
    nodeIds.add(node.id);
    for (const issue of validateNode(node)) {
      if (issue.severity === 'error') errors.push(issue);
      else warnings.push(issue);
    }
  }

  for (const edge of graph.edges) {
    if (!EDGE_TYPE_SET.has(edge.type)) {
      errors.push({
        severity: 'error',
        code: 'invalid_edge_type',
        message: `${edge.id}: invalid edge type "${String(edge.type)}"`,
      });
    }
    if (edge.factType !== 'asserted' && edge.factType !== 'derived') {
      errors.push({
        severity: 'error',
        code: 'invalid_fact_type',
        message: `${edge.id}: invalid factType "${String(edge.factType)}"`,
      });
    }
    for (const endpoint of [edge.from, edge.to]) {
      if (!nodeIds.has(endpoint)) {
        errors.push({
          severity: 'error',
          code: 'missing_endpoint',
          message: `${edge.id}: endpoint "${endpoint}" has no node`,
        });
      }
    }
    if (edge.from === edge.to) {
      warnings.push({
        severity: 'warning',
        code: 'self_loop',
        message: edge.id,
      });
    }
    const key = `${edge.type}|${edge.from}|${edge.to}`;
    if (edgeKeys.has(key)) {
      errors.push({
        severity: 'error',
        code: 'duplicate_edge',
        message: key,
      });
    }
    edgeKeys.add(key);
    if (hasInvalidRange(edge.validFrom, edge.validTo)) {
      errors.push({
        severity: 'error',
        code: 'invalid_time_range',
        message: `${edge.id}: validFrom ${String(edge.validFrom)} > validTo ${String(edge.validTo)}`,
      });
    }
    if (!Array.isArray(edge.provenance) || edge.provenance.length === 0) {
      errors.push({
        severity: 'error',
        code: 'missing_provenance',
        message: `${edge.id}: no provenance`,
      });
    }
  }

  return { errors, warnings, ok: errors.length === 0 };
}
