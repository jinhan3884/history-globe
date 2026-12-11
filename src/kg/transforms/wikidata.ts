/**
 * Gate 5 — Wikidata structured facts → graph edges.
 *
 * Source of truth: data/knowledge/entities-knowledge.json (built only for
 * confirmed/probable entities). Each reference is resolved against the
 * registry in this deterministic order:
 *
 *   1. reference QID belongs to a registry entity  → link that polity node
 *   2. reference label nameKey belongs to a registry entity → link it
 *   3. reference has a QID → minimal external node `ha:ext:wikidata:<QID>`
 *   4. reference has only a label  → `ha:ext:name:<slug>`
 *   5. neither → skipped and counted (never fabricated)
 *
 * Wikipedia prose is never parsed into relationships (v0.1 exclusion).
 */
import { nameKey } from '../../knowledge/slug';
import type {
  EntityKnowledge,
  KnowledgeRegistry,
  KnowledgeReference,
} from '../../knowledge/types';
import type { KGEdge, KGNode, NodeType } from '../types';
import {
  externalNameId,
  externalNodeType,
  externalWikidataNodeId,
  wikidataProvenance,
} from '../ontology';

export type ReferenceRole = 'capital' | 'predecessor' | 'successor';

const ROLE_PROP: Record<ReferenceRole, string> = {
  capital: 'P36',
  predecessor: 'P155',
  successor: 'P1366',
};

const ROLE_EDGE_TYPE: Record<ReferenceRole, KGEdge['type']> = {
  capital: 'CAPITAL_OF',
  predecessor: 'PREDECESSOR_OF',
  successor: 'SUCCESSOR_OF',
};

export interface WikidataEdgeBuildResult {
  /** CAPITAL_OF / PREDECESSOR_OF / SUCCESSOR_OF edges. */
  factEdges: KGEdge[];
  /** HAS_EXTERNAL_ID edges: registry entity → its own Wikidata QID stub. */
  externalIdEdges: KGEdge[];
  /** External stub nodes created by this transform (deduped by id). */
  externalNodes: KGNode[];
  /** References with neither QID nor label (skipped, never fabricated). */
  skippedReferences: number;
  /** A QID/label referenced under several roles; first role's type is kept. */
  roleCollisions: number;
}

export function buildWikidataEdges(
  knowledge: KnowledgeRegistry,
  lookup: { byQid: Map<string, string>; byNameKey: Map<string, string> },
): WikidataEdgeBuildResult {
  const factEdges: KGEdge[] = [];
  const externalIdEdges: KGEdge[] = [];
  const registered = new Map<string, KGNode>();
  let skippedReferences = 0;
  let roleCollisions = 0;

  const entityIds = Object.keys(knowledge.knowledge).toSorted();
  for (const entityId of entityIds) {
    const entry: EntityKnowledge = knowledge.knowledge[entityId]!;
    const qid = entry.wikidataId;
    if (!qid) continue;
    const fetchedAt = entry.provenance.wikidataFetchedAt;

    for (const role of ['capital', 'predecessor', 'successor'] as const) {
      const refs = entry[`${role}s`] ?? [];
      for (const ref of refs) {
        const target = resolveReference(ref, role);
        if (!target) {
          skippedReferences += 1;
          continue;
        }
        if (target === entityId) continue; // degenerate self-reference
        factEdges.push({
          id: `wikidata:${ROLE_EDGE_TYPE[role]}:${entityId}:${target}`,
          from: entityId,
          to: target,
          type: ROLE_EDGE_TYPE[role],
          factType: 'asserted',
          provenance: [wikidataProvenance(qid, ROLE_PROP[role], fetchedAt)],
        });
      }
    }

    // The entity's own QID as an explicit external-ID relationship + stub.
    const stub = ownQidStub(qid, entry);
    registerExternal(stub);
    externalIdEdges.push({
      id: `wikidata:HAS_EXTERNAL_ID:${entityId}`,
      from: entityId,
      to: stub.id,
      type: 'HAS_EXTERNAL_ID',
      factType: 'asserted',
      provenance: [wikidataProvenance(qid, 'wikidata_id', fetchedAt)],
    });
  }

  return {
    factEdges,
    externalIdEdges,
    externalNodes: [...registered.values()].toSorted((a, b) =>
      a.id.localeCompare(b.id),
    ),
    skippedReferences,
    roleCollisions,
  };

  function registerExternal(node: KGNode): boolean {
    const existing = registered.get(node.id);
    if (existing) {
      // Same id under a different node type means the role rule clashed;
      // re-registering an identical stub is a normal dedupe, not a clash.
      if (existing.type !== node.type) roleCollisions += 1;
      return false;
    }
    registered.set(node.id, node);
    return true;
  }

  function resolveReference(
    ref: KnowledgeReference,
    role: ReferenceRole,
  ): string | null {
    const nodeType: NodeType = externalNodeType(role);

    // 1. The QID belongs to a registry entity.
    if (ref.wikidataId) {
      const registryId = lookup.byQid.get(ref.wikidataId);
      if (registryId) return registryId;
    }
    // 2. The label normalizes to a registry entity.
    if (ref.label) {
      const registryId = lookup.byNameKey.get(nameKey(ref.label));
      if (registryId) return registryId;
    }
    // 3. QID-only external node.
    if (ref.wikidataId) {
      const id = externalWikidataNodeId(ref.wikidataId);
      registerExternal({
        id,
        type: nodeType,
        label: ref.label ?? ref.wikidataId,
        properties: { external: true, role },
        provenance: [wikidataProvenance(ref.wikidataId, ROLE_PROP[role])],
      });
      return id;
    }
    // 4. Label-only external node.
    if (ref.label) {
      const id = externalNameId(ref.label);
      registerExternal({
        id,
        type: nodeType,
        label: ref.label,
        properties: { external: true },
        provenance: [wikidataProvenance(null, ROLE_PROP[role])],
      });
      return id;
    }
    return null;
  }
}

/** Stub node representing the registry entity's own Wikidata identity. */
function ownQidStub(qid: string, entry: EntityKnowledge): KGNode {
  return {
    id: externalWikidataNodeId(qid),
    type: 'polity',
    label: entry.label || entry.entityId,
    properties: { external: true },
    provenance: [
      wikidataProvenance(qid, 'entity_id', entry.provenance.wikidataFetchedAt),
    ],
  };
}
