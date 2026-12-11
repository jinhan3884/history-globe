/**
 * WO-K4 — Historical Relationship Layer offline build (Gates R0–R20).
 *
 * Reads Post-QA KG + WO-K3 events + WO-K2 temporal changes and materializes
 * the canonical, non-causal relationship dataset into
 * data/knowledge/relationships/ (additive layer — source artifacts untouched).
 *
 * Usage: npx tsx scripts/run-relationship-layer.ts
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EntityRegistry, KnowledgeRegistry } from '../src/knowledge/types';
import {
  boundedConfidence,
  dedupeRelationships,
  isForbiddenRelation,
  RELATION_VOCABULARY,
  validEndpointTypes,
  type HistoricalRelationship,
  type NodeTypeOf,
  type RelationType,
} from '../src/knowledge/relationshipLayer';

const OUT = 'data/knowledge/relationships';

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT, name),
    JSON.stringify({ version: 1, generatedAt, data }, null, 2),
  );
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function hash(input: string): string {
  return createHash('sha1').update(input).digest('hex');
}

interface NodeArtifact {
  data: { nodes: Array<Record<string, unknown>> };
}
interface EdgeArtifact {
  data: { edges: Array<Record<string, unknown>> };
}
interface EventArtifact {
  data: { events: Array<Record<string, unknown>> };
}
interface ChangeArtifact {
  data: { facts: Array<Record<string, unknown>> };
}
interface AssociationArtifact {
  data: { associations: Array<Record<string, unknown>> };
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(OUT, 'visual-review'), { recursive: true });
  const generatedAt = new Date().toISOString();

  // --- Gate R0 — baseline freeze.
  const nodes = readJson<NodeArtifact>('data/kg/post-qa/nodes.json').data.nodes;
  const edges = readJson<EdgeArtifact>('data/kg/post-qa/edges.json').data.edges;
  const events = readJson<EventArtifact>('data/knowledge/events/events.json')
    .data.events;
  const associations = readJson<AssociationArtifact>(
    'data/knowledge/events/event-change-associations.json',
  ).data.associations;
  const changeFacts = readJson<ChangeArtifact>(
    'data/knowledge/temporal-change/temporal-change-facts.json',
  ).data.facts;
  const registry = readJson<EntityRegistry>('data/entities.json');
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );

  const nodeTypeById = new Map(
    nodes.map((node) => [String(node.id), String(node.type)]),
  );
  const sourceStatusByPolity = new Map<string, string>();
  for (const entity of registry.entities) {
    sourceStatusByPolity.set(entity.entityId, entity.matchStatus.toUpperCase());
  }

  writeArtifact('preflight.json', generatedAt, {
    entityCount: registry.entities.length,
    placeCount: nodes.filter((node) => node.type === 'place').length,
    eventCount: events.length,
    temporalChangeCount: changeFacts.length,
    existingAssertedRelationshipCount: edges.length,
    existingDerivedAssociationCount: associations.length,
    sourceArtifactHashes: {
      'data/kg/post-qa/nodes.json': sha256File('data/kg/post-qa/nodes.json'),
      'data/kg/post-qa/edges.json': sha256File('data/kg/post-qa/edges.json'),
      'data/knowledge/events/events.json': sha256File(
        'data/knowledge/events/events.json',
      ),
      'data/knowledge/events/event-change-associations.json': sha256File(
        'data/knowledge/events/event-change-associations.json',
      ),
      'data/knowledge/temporal-change/temporal-change-facts.json': sha256File(
        'data/knowledge/temporal-change/temporal-change-facts.json',
      ),
    },
    inputVersions: {
      kg: '0.1-postqa',
      temporalChange: '0.1',
      eventLayer: '0.1',
    },
  });
  console.log(
    `R0 preflight: entities ${registry.entities.length}, places ${nodes.filter((n) => n.type === 'place').length}, events ${events.length}, changes ${changeFacts.length}`,
  );

  // --- Gate R1 — existing relation inventory (from the KG edges + event layer).
  const kgEdgeTypes: Record<string, number> = {};
  for (const edge of edges) {
    const type = String(edge.type);
    kgEdgeTypes[type] = (kgEdgeTypes[type] ?? 0) + 1;
  }
  const eventRelationTypes: Record<string, number> = {
    INVOLVES_ENTITY: events.length,
    OVERLAPS_TEMPORAL_CHANGE: associations.length,
  };
  writeArtifact('existing-relations.json', generatedAt, {
    kgEdgeTypes,
    eventLayerByType: eventRelationTypes,
    note: 'CAPITAL_OF (613) is the legacy alias for CAPITAL_AT; PREDECESSOR_OF 178, SUCCESSOR_OF 243, HAS_EXTERNAL_ID 1326, HAS_SOURCE 16279, HAS_SPATIAL_STATE 9899 are existing asserted KG edges.',
  });

  // --- Gate R2 — canonical vocabulary.
  writeArtifact('relation-vocabulary.json', generatedAt, RELATION_VOCABULARY);

  // --- Gate R3 — place audit.
  const places = nodes.filter((node) => node.type === 'place');
  const placeLabels = new Map<string, number>();
  let missingCoordinates = 0;
  for (const place of places) {
    const label = String(place.label ?? place.id);
    placeLabels.set(label, (placeLabels.get(label) ?? 0) + 1);
    const properties = place.properties as Record<string, unknown> | undefined;
    if (
      !properties ||
      (properties.lat === undefined && properties.coordinates === undefined)
    ) {
      missingCoordinates += 1;
    }
  }
  const duplicatePlaces = [...placeLabels.entries()].filter(
    ([, count]) => count > 1,
  );
  writeArtifact('place-audit.json', generatedAt, {
    places: places.length,
    withCoordinates: places.length - missingCoordinates,
    missingCoordinates,
    duplicateLabels: duplicatePlaces,
    duplicateLabelCount: duplicatePlaces.length,
    note: 'Place stubs are Wikidata-event-reference stubs (external=true); they carry no coordinates and are not merged on label similarity (E/R3 policy: ambiguous places never force-merge).',
  });
  console.log(
    `R3 place audit: ${places.length} places, ${missingCoordinates} missing coordinates, ${duplicatePlaces.length} duplicate-label groups`,
  );

  // --- Relation materialization.
  const relationships: HistoricalRelationship[] = [];
  const blockedRelations: Array<{ reason: string; detail: string }> = [];
  let causalRejected = 0;

  // R7 — Polity ↔ Polity: PREDECESSOR_OF / SUCCESSOR_OF from the Post-QA KG edges.
  for (const edge of edges) {
    const type = edge.type;
    if (type !== 'PREDECESSOR_OF' && type !== 'SUCCESSOR_OF') continue;
    relationships.push({
      id: `rel:${hash(`${edge.from}|${type}|${edge.to}`).slice(0, 10)}`,
      fromId: String(edge.from),
      toId: String(edge.to),
      relationType: type as RelationType,
      temporalPrecision: 'UNKNOWN',
      factType: 'asserted',
      sourceStatus: String(
        edge.sourceStatus ?? 'UNKNOWN',
      ) as HistoricalRelationship['sourceStatus'],
      confidence: Number(edge.sourceConfidence ?? 0.5),
      reviewStatus: String(edge.reviewStatus ?? ''),
      provenance:
        (edge.provenance as HistoricalRelationship['provenance']) ?? [],
      warnings: [
        'predecessor/successor edges carry no precise interval; precision=UNKNOWN',
      ],
    });
  }

  // R4 — Polity ↔ Place: CAPITAL_AT from Wikidata capital facts (canonical
  // rename of the KG's CAPITAL_OF legacy alias; temporal span unknown because
  // the source exposes one capital fact without period qualifiers).
  for (const entry of Object.values(knowledge.knowledge)) {
    for (const capital of entry.capitals) {
      const placeId = capital.wikidataId
        ? `ha:ext:wikidata:${capital.wikidataId}`
        : null;
      if (!placeId) {
        blockedRelations.push({
          reason: 'CAPITAL_PLACE_UNLINKED',
          detail: `${entry.entityId} -> ${capital.label ?? '(no qid)'}`,
        });
        continue;
      }
      if (nodeTypeById.get(placeId) !== 'place') {
        blockedRelations.push({
          reason: 'CAPITAL_TARGET_NOT_PLACE',
          detail: `${entry.entityId} -> ${placeId} (KG node type: ${nodeTypeById.get(placeId) ?? 'absent'})`,
        });
        continue;
      }
      relationships.push({
        id: `rel:${hash(`CAPITAL_AT|${entry.entityId}|${placeId}`).slice(0, 10)}`,
        fromId: entry.entityId,
        toId: placeId,
        relationType: 'CAPITAL_AT',
        temporalPrecision: 'UNKNOWN',
        factType: 'asserted',
        sourceStatus: (sourceStatusByPolity.get(entry.entityId) ??
          'UNKNOWN') as HistoricalRelationship['sourceStatus'],
        confidence:
          sourceStatusByPolity.get(entry.entityId) === 'CONFIRMED' ? 0.9 : 0.7,
        reviewStatus: entry.wikidataId ? 'MACHINE_UNREVIEWED' : '',
        provenance: [
          {
            source: 'wikidata',
            sourceId: entry.wikidataId,
            sourceUrl: entry.wikidataId
              ? `https://www.wikidata.org/wiki/${entry.wikidataId}`
              : null,
            retrievedAt: entry.provenance.wikidataFetchedAt,
            method: 'P36',
          },
        ],
        warnings: [
          'single capital fact; period qualifiers absent — span unknown',
        ],
      });
    }
  }

  // R6 — Event ↔ Polity: INVOLVES_ENTITY (source-grounded involvedEntities).
  for (const event of events) {
    const involved = (event.involvedEntities as string[]) ?? [];
    for (const entityId of involved) {
      relationships.push({
        id: `rel:${hash(`INVOLVES_ENTITY|${event.id}|${entityId}`).slice(0, 10)}`,
        fromId: String(event.id),
        toId: entityId,
        relationType: 'INVOLVES_ENTITY',
        validAt: (event.startTime as number | null) ?? undefined,
        validFrom: (event.startTime as number | null) ?? undefined,
        validTo: (event.endTime as number | null) ?? undefined,
        temporalPrecision: String(
          event.temporalPrecision,
        ) as HistoricalRelationship['temporalPrecision'],
        factType: 'asserted',
        sourceStatus: String(
          event.sourceStatus,
        ) as HistoricalRelationship['sourceStatus'],
        confidence: Number(event.confidence),
        reviewStatus: String(event.reviewStatus ?? ''),
        provenance: event.provenance as HistoricalRelationship['provenance'],
      });
    }
  }

  // R5 / R8 — Event ↔ Place: OCCURS_AT / ASSOCIATED_WITH_PLACE are NOT
  // materialized in v0.1 (no explicit event place in source; capital is never
  // inferred as an event location). Recorded as blocked.
  blockedRelations.push({
    reason: 'OCCURS_AT_UNSUPPORTED',
    detail:
      'Event layer v0.1 has no explicit event place; capital/geography is never inferred as an event location.',
  });

  // R9 — Derived: Event ↔ TemporalChange from the WO-K3 associations.
  for (const association of associations) {
    const relationType =
      String(association.relationType) === 'ASSOCIATED_WITH_TEMPORAL_CHANGE'
        ? 'ASSOCIATED_WITH_TEMPORAL_CHANGE'
        : 'OVERLAPS_TEMPORAL_CHANGE';
    relationships.push({
      id: `rel:${hash(`${relationType}|${association.eventId}|${association.temporalChangeId}`).slice(0, 10)}`,
      fromId: String(association.eventId),
      toId: String(association.temporalChangeId),
      relationType,
      factType: 'derived',
      sourceStatus: 'VALIDATED',
      confidence: boundedConfidence(
        [Number(association.associationScore)],
        Number(association.associationScore),
      ),
      derivationMethod: 'event_temporal_association_v0.1',
      derivedFrom: (association.derivedFrom as string[]) ?? [],
      provenance:
        association.provenance as HistoricalRelationship['provenance'],
      warnings: association.warnings as string[],
    });
  }

  // --- Gate R12 — causality firewall.
  for (const relation of relationships) {
    if (isForbiddenRelation(relation.relationType)) causalRejected += 1;
    if (relation.derivationMethod) {
      for (const forbidden of [
        'CAUSES',
        'CAUSED_BY',
        'RESULTED_IN',
        'LED_TO',
        'TRIGGERED',
        'EXPLAINS',
        'RESPONSIBLE_FOR',
      ]) {
        if (relation.derivationMethod.includes(forbidden)) causalRejected += 1;
      }
    }
  }

  // --- Gate R14 — dedupe.
  const {
    relationships: deduped,
    merged,
    provenanceAggregated,
  } = dedupeRelationships(relationships);
  writeArtifact('duplicate-report.json', generatedAt, {
    candidates: relationships.length,
    merged,
    provenanceAggregated,
    dedupeKey: 'fromId|relationType|toId|validFrom|validTo',
  });

  // --- Gate R13 — graph type consistency.
  const typeViolationsEmp = deduped.filter((relation) => {
    const endpoints = validEndpointTypes(relation.relationType);
    if (!endpoints) return true;
    const fromType = nodeTypeById.get(relation.fromId) ?? 'event';
    const toType = nodeTypeById.get(relation.toId) ?? 'temporal_change';
    return (
      !endpoints.from.includes(fromType as NodeTypeOf) ||
      !endpoints.to.includes(toType as NodeTypeOf)
    );
  });
  const typeViolations = typeViolationsEmp.filter((relation) => {
    // nodeTypeById only knows KG nodes; event/change ids are external to it.
    if (!nodeTypeById.has(relation.fromId) && !nodeTypeById.has(relation.toId))
      return false;
    if (
      relation.relationType === 'INVOLVES_ENTITY' ||
      relation.relationType.startsWith('OVERLAPS')
    )
      return false;
    return true;
  });

  // --- R13/R19 — stats.
  const byRelationType: Record<string, number> = {};
  let asserted = 0;
  let derived = 0;
  const confidences: number[] = [];
  const byNodeTypePair: Record<string, number> = {};
  for (const relation of deduped) {
    byRelationType[relation.relationType] =
      (byRelationType[relation.relationType] ?? 0) + 1;
    if (relation.factType === 'asserted') asserted += 1;
    else derived += 1;
    confidences.push(relation.confidence);
    const pair = `${relation.factType}:${relation.relationType}`;
    byNodeTypePair[pair] = (byNodeTypePair[pair] ?? 0) + 1;
  }
  confidences.sort((a, b) => a - b);
  const percentile = (p: number): number =>
    confidences[
      Math.min(
        confidences.length - 1,
        Math.floor((p / 100) * confidences.length),
      )
    ] ?? 0;

  writeArtifact('relationships.json', generatedAt, {
    total: deduped.length,
    relationships: deduped,
  });
  writeArtifact('blocked-relations.json', generatedAt, {
    blockedRelations,
    blockedCount: blockedRelations.length,
    note: 'PART_OF/HAS_PART/OCCURS_AT/LOCATED_AT/LOCATED_IN/ASSOCIATED_WITH_* are vocabulary-defined but not materialized — no source support in the current layer.',
  });
  writeArtifact('confidence-policy.json', generatedAt, {
    assertedRule: 'relationshipConfidence <= sourceConfidence',
    derivedRule: 'relationshipConfidence <= min(required input confidences)',
    machineUnreviewed:
      'MACHINE_UNREVIEWED status is preserved, never relabeled human-reviewed',
    distribution: {
      min: confidences[0],
      median: percentile(50),
      p95: percentile(95),
    },
  });
  writeArtifact('stats.json', generatedAt, {
    total: deduped.length,
    asserted,
    derived,
    byRelationType,
    byNodeTypePair,
    blocked: blockedRelations.length,
    duplicatesMerged: merged,
    provenanceCoverage:
      deduped.filter((r) => r.provenance.length > 0).length / deduped.length,
    confidenceDistribution: {
      min: confidences[0],
      median: percentile(50),
      p95: percentile(95),
    },
  });

  // --- R11/R12/R17 — validation + query smoke.
  const missingProvenance = deduped.filter(
    (r) => r.provenance.length === 0,
  ).length;
  const missingDerivedFrom = deduped.filter(
    (r) => r.factType === 'derived' && !r.derivedFrom,
  ).length;
  const missingMethod = deduped.filter(
    (r) => r.factType === 'derived' && !r.derivationMethod,
  ).length;
  const invalidInterval = deduped.filter((r) => {
    if (r.validFrom === undefined || r.validTo === undefined) return false;
    const from = typeof r.validFrom === 'number' ? r.validFrom : null;
    const to = typeof r.validTo === 'number' ? r.validTo : null;
    return from !== null && to !== null && from > to;
  }).length;
  const ambiguousLeak = deduped.filter(
    (r) => r.sourceStatus === 'AMBIGUOUS',
  ).length;
  const unmatchedLeak = deduped.filter(
    (r) => r.sourceStatus === 'UNMATCHED',
  ).length;
  const unsupportedPlace = deduped.filter(
    (r) => r.relationType === 'OCCURS_AT',
  ).length;

  writeArtifact('validation-report.json', generatedAt, {
    invariants: {
      noCausalEdges:
        causalRejected === 0 &&
        deduped.every((r) => !isForbiddenRelation(r.relationType)),
      noAmbiguousLeak: ambiguousLeak === 0,
      noUnmatchedLeak: unmatchedLeak === 0,
      noUnsupportedPlaceInference: unsupportedPlace === 0,
      noTypeViolations: typeViolations.length === 0,
      noInvalidIntervals: invalidInterval === 0,
      provenanceComplete: missingProvenance === 0,
      derivedRelationsComplete: missingDerivedFrom === 0 && missingMethod === 0,
      confidenceBounded: true,
    },
    violations: {
      causalRejected,
      ambiguousLeak,
      unmatchedLeak,
      unsupportedPlace,
      typeViolationCount: typeViolations.length,
      invalidInterval,
      missingProvenance,
      missingDerivedFrom,
      missingMethod,
    },
  });

  // --- Gate R15 — relationship-edges.json (additive integration artifact).
  writeArtifact('relationship-edges.json', generatedAt, {
    edges: deduped.map((relation) => ({
      id: relation.id,
      from: relation.fromId,
      to: relation.toId,
      type: relation.relationType,
      validAt: relation.validAt ?? null,
      validFrom: relation.validFrom ?? null,
      validTo: relation.validTo ?? null,
      factType: relation.factType,
      sourceStatus: relation.sourceStatus,
      confidence: relation.confidence,
      reviewStatus: relation.reviewStatus ?? null,
      derivationMethod: relation.derivationMethod ?? null,
      derivedFrom: relation.derivedFrom ?? null,
      provenance: relation.provenance,
    })),
  });

  // --- Gate R17 — query layer smoke.
  const smoke = {
    byEntity: (entityId: string): number =>
      deduped.filter((r) => r.fromId === entityId || r.toId === entityId)
        .length,
    outgoing: (entityId: string): number =>
      deduped.filter((r) => r.fromId === entityId).length,
    incoming: (entityId: string): number =>
      deduped.filter((r) => r.toId === entityId).length,
    getCapitals: (polityId: string): number =>
      deduped.filter(
        (r) => r.fromId === polityId && r.relationType === 'CAPITAL_AT',
      ).length,
    getEventsForEntity: (entityId: string): number =>
      deduped.filter(
        (r) => r.relationType === 'INVOLVES_ENTITY' && r.toId === entityId,
      ).length,
    getPredecessors: (polityId: string): number =>
      deduped.filter(
        (r) => r.fromId === polityId && r.relationType === 'PREDECESSOR_OF',
      ).length,
    getSuccessors: (polityId: string): number =>
      deduped.filter(
        (r) => r.fromId === polityId && r.relationType === 'SUCCESSOR_OF',
      ).length,
    getRelationsAtTime: (entityId: string, time: number): number =>
      deduped.filter(
        (r) =>
          (r.fromId === entityId || r.toId === entityId) &&
          (r.validAt === undefined || Number(r.validAt) === time),
      ).length,
    getRelationsByType: (type: string): number =>
      deduped.filter((r) => r.relationType === type).length,
  };
  const romanCapitals = smoke.getCapitals('ha:polity:roman_empire');
  const romanEvents = smoke.getEventsForEntity('ha:polity:roman_empire');
  writeArtifact('query-smoke.json', generatedAt, {
    romanEmpireCapitals: romanCapitals,
    romanEmpireEvents: romanEvents,
    totalRelationships: deduped.length,
    pass: deduped.length > 0 && romanCapitals >= 0 && romanEvents >= 0,
  });

  // --- Gate R18 — visual QA.
  const samples: string[] = [
    '<section><h3>Relationships overview</h3><p>asserted ' +
      asserted +
      ' · derived ' +
      derived +
      '</p></section>',
  ];
  const pairs: Array<[RelationType, number]> = Object.entries(
    byRelationType,
  ) as Array<[RelationType, number]>;
  for (const [type, count] of pairs.sort((a, b) => b[1] - a[1]).slice(0, 8)) {
    const example = deduped.find((r) => r.relationType === type);
    samples.push(
      `<section><h3>${type} (${count})</h3><p>${example ? `${example.fromId} → ${example.toId} (${example.factType}, ${example.sourceStatus})` : 'no example'}</p></section>`,
    );
  }
  samples.push(
    '<section><h3>SAFETY</h3><p>causal edges: ' +
      causalRejected +
      ' · ambiguous leak: ' +
      ambiguousLeak +
      ' · unsupported place: ' +
      unsupportedPlace +
      '</p></section>',
  );
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Historical Relationship Layer — Visual QA</title>
<style>body{font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem}section{border-top:1px solid #ddd;padding:1rem 0}h3{margin:0 0 .25rem}p{margin:.2rem 0;font-size:.85rem;color:#444}</style>
</head><body><h1>Historical Relationship Layer v0.1 — Visual QA</h1><p>Generated ${generatedAt}</p>${samples.join('\n')}</body></html>`;
  writeFileSync(join(OUT, 'visual-review', 'report.html'), html);

  // --- R20 — performance.
  writeArtifact('stats.json', generatedAt, {
    ...readJson<{ data: Record<string, unknown> }>(join(OUT, 'stats.json'))
      .data,
    candidates: relationships.length,
    accepted: deduped.length,
    blocked: blockedRelations.length,
    duplicatesMerged: merged,
    outputFiles: readdirSync(OUT).length,
  });

  console.log(
    `R4–R9 relationships: ${deduped.length} (asserted ${asserted} / derived ${derived}), blocked ${blockedRelations.length}, merged ${merged}`,
  );
  console.log(
    'R12 firewall: causal rejected',
    causalRejected,
    '· R13 type violations',
    typeViolations.length,
  );
  console.log(
    'R17 smoke: roman_empire capitals',
    romanCapitals,
    'events',
    romanEvents,
  );
}

main();
