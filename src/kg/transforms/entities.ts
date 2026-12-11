/**
 * Gate 3 — Entity Registry → KG polity nodes.
 *
 * Deterministic: one node per registry entity, `entity_id` preserved as the
 * node id, label = canonical dataset name, aliases/sourceFeatureNames kept in
 * properties, Wikidata QID kept as an external ID (never a primary key).
 */
import type { HistoryEntity } from '../../knowledge/types';
import type { KGNode } from '../types';
import { datasetProvenance, wikidataProvenance } from '../ontology';
import { nameKey } from '../../knowledge/slug';

export function entityToPolityNode(
  entity: HistoryEntity,
  options: { registryGeneratedAt: string; wikidataFetchedAt?: string | null },
): KGNode {
  const provenance = [
    datasetProvenance('data/entities.json', 'entity_registry_extraction'),
  ];
  if (entity.wikidataId) {
    // retrievedAt reflects the run that actually resolved this QID.
    provenance[0].retrievedAt = options.registryGeneratedAt;
    provenance.push(
      wikidataProvenance(
        entity.wikidataId,
        entity.matchMethod ?? 'wikidata_match',
        options.wikidataFetchedAt ?? null,
      ),
    );
  }

  return {
    id: entity.entityId,
    type: 'polity',
    label: entity.name,
    properties: {
      aliases: entity.aliases,
      sourceFeatureNames: entity.sourceFeatureNames,
      matchStatus: entity.matchStatus,
      matchConfidence: entity.matchConfidence,
      firstYear: entity.firstYear,
      lastYear: entity.lastYear,
      featureCount: entity.featureCount,
    },
    ...(entity.wikidataId
      ? { externalIds: { wikidata: entity.wikidataId } }
      : {}),
    provenance,
  };
}

/**
 * Lookup maps shared by all transforms: nameKey → entityId (canonical name,
 * every original dataset spelling, and the matched Wikidata label) and
 * QID → entityId. Registry entities are unique per nameKey by construction.
 */
export function buildEntityLookup(entities: HistoryEntity[]): {
  byNameKey: Map<string, string>;
  byQid: Map<string, string>;
  byId: Map<string, HistoryEntity>;
} {
  const byNameKey = new Map<string, string>();
  const byQid = new Map<string, string>();
  const byId = new Map<string, HistoryEntity>();
  for (const entity of entities) {
    byId.set(entity.entityId, entity);
    byNameKey.set(nameKey(entity.name), entity.entityId);
    for (const spelling of entity.sourceFeatureNames) {
      const key = nameKey(spelling);
      if (!byNameKey.has(key)) byNameKey.set(key, entity.entityId);
    }
    if (entity.matchedLabel) {
      const key = nameKey(entity.matchedLabel);
      if (!byNameKey.has(key)) byNameKey.set(key, entity.entityId);
    }
    if (entity.wikidataId && !byQid.has(entity.wikidataId)) {
      byQid.set(entity.wikidataId, entity.entityId);
    }
  }
  return { byNameKey, byQid, byId };
}
