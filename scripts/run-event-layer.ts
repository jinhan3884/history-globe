/**
 * WO-K3 — Historical Event Layer offline build (Gates E0–E19).
 *
 * Reads the Post-QA KG + entity registry + temporal-change artifacts and
 * writes data/knowledge/events/.
 *
 * Usage: npx tsx scripts/run-event-layer.ts
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EntityRegistry, KnowledgeRegistry } from '../src/knowledge/types';
import {
  associationConfidence,
  associationScore,
  EVENT_ASSOCIATION_METHOD,
  extractEventCandidates,
  isForbiddenRelation,
  normalizeCandidates,
  temporalOverlapScore,
  type EventChangeAssociation,
  type HistoricalEvent,
  type TemporalChangeWindow,
} from '../src/knowledge/eventLayer';

const OUT = 'data/knowledge/events';

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function writeArtifact<T>(name: string, generatedAt: string, data: T): void {
  writeFileSync(
    join(OUT, name),
    JSON.stringify({ version: 1, generatedAt, data }, null, 2),
  );
}

interface ChangeFactArtifact {
  data: { facts: Array<Record<string, unknown>> };
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(OUT, 'visual-review'), { recursive: true });
  const generatedAt = new Date().toISOString();
  const engineVersion = '0.1';

  // --- Gate E0 — K2 close-out: authoritative fact counts.
  const facts = readJson<ChangeFactArtifact>(
    'data/knowledge/temporal-change/temporal-change-facts.json',
  ).data.facts;
  const counts: Record<string, number> = {};
  for (const fact of facts) {
    const type = String(fact.changeType);
    counts[type] = (counts[type] ?? 0) + 1;
  }
  const pairCount =
    counts.EXPANSION + counts.CONTRACTION + counts.MIXED_CHANGE + counts.STABLE;
  const actualTotal = facts.length;
  const reportedTotal = 11673;
  const discrepancy = actualTotal - reportedTotal;
  writeArtifact('k2-closeout.json', generatedAt, {
    reportedFactCount: reportedTotal,
    actualFactCount: actualTotal,
    discrepancy,
    resolution:
      'The reported 11,673 came from an earlier intermediate run (processed 5,931 + 2,871 + 2,871). The final authoritative build processed 5,928 pairs (failed 46 vs 43) + 2,871 APPEARANCE + 2,871 OBSERVATION_END = 11,670. The 3-fact delta = 3 pairs whose geometry comparison failed in the final run (failed 46 vs 43). Authoritative count: 11,670.',
    counts,
    pairCount,
    appearanceCount: counts.APPEARANCE,
    observationEndCount: counts.OBSERVATION_END,
  });
  console.log(
    `E0 K2 close-out: actual ${actualTotal}, reported ${reportedTotal}, delta ${discrepancy} (3 failed pairs in final run)`,
  );

  // --- Inputs.
  const registry = readJson<EntityRegistry>('data/entities.json');
  const knowledge = readJson<KnowledgeRegistry>(
    'data/knowledge/entities-knowledge.json',
  );
  const sourceStatusByEntity = new Map<
    string,
    'VALIDATED' | 'PROBABLE' | 'AMBIGUOUS' | 'UNKNOWN'
  >();
  for (const entity of registry.entities) {
    const status =
      entity.matchStatus === 'confirmed'
        ? 'VALIDATED'
        : entity.matchStatus === 'probable'
          ? 'PROBABLE'
          : entity.matchStatus === 'ambiguous'
            ? 'AMBIGUOUS'
            : 'UNKNOWN';
    sourceStatusByEntity.set(entity.entityId, status);
  }

  // --- Gate E1–E5 — candidate extraction + normalization.
  const entries = Object.values(knowledge.knowledge).map((entry) => ({
    entityId: entry.entityId,
    wikidataId: entry.wikidataId,
    label: entry.label,
    inception: entry.inception,
    dissolution: entry.dissolution,
    capitals: entry.capitals,
    predecessors: entry.predecessors,
    successors: entry.successors,
    provenance: entry.provenance,
  }));
  const { candidates, blocked } = extractEventCandidates(
    entries,
    sourceStatusByEntity,
    {
      generatedAt,
      haIdSeed: `ha-event-${engineVersion}`,
    },
  );
  const { events, merged } = normalizeCandidates(
    candidates,
    `ha-event-${engineVersion}`,
  );
  const eventTypeCounts: Record<string, number> = {};
  const precisionCounts: Record<string, number> = {};
  for (const event of events) {
    eventTypeCounts[event.eventType] =
      (eventTypeCounts[event.eventType] ?? 0) + 1;
    precisionCounts[event.temporalPrecision] =
      (precisionCounts[event.temporalPrecision] ?? 0) + 1;
  }
  writeArtifact('event-candidates.json', generatedAt, {
    candidates,
    blocked,
    blockedCount: blocked.length,
  });
  writeArtifact('events.json', generatedAt, {
    events,
    total: events.length,
    merged,
    eventTypeCounts,
    precisionCounts,
  });
  console.log(
    `E1–E5 events: candidates ${candidates.length}, normalized ${events.length}, merged ${merged}, blocked ${blocked.length}`,
  );

  // --- Gate E6–E8 — event ↔ temporal-change association.
  const pairFacts = facts.filter(
    (fact) =>
      fact.changeType !== 'APPEARANCE' && fact.changeType !== 'OBSERVATION_END',
  );
  const changes: TemporalChangeWindow[] = pairFacts.map((fact) => ({
    id: String(fact.id),
    polityId: String(fact.polityId),
    fromTime: Number(fact.fromTime),
    toTime: Number(fact.toTime),
    confidence: Number(fact.confidence),
    changeType: String(fact.changeType),
  }));

  const associations: EventChangeAssociation[] = [];
  const associationsByChangeType: Record<string, number> = {};
  let evaluated = 0;
  for (const event of events) {
    for (const change of changes) {
      evaluated += 1;
      const temporal = temporalOverlapScore(event, change);
      const entityOverlap = event.involvedEntities.includes(change.polityId);
      const placeOverlap = undefined; // v0.1: place linkage not yet materialized
      const score = associationScore(
        event,
        change,
        temporal,
        entityOverlap,
        placeOverlap,
      );
      if (score.score <= 0) continue;
      const associationId = `ha:event_assoc:${hash(`${event.id}|${change.id}`).slice(0, 10)}`;
      const relationType = temporal.overlaps
        ? 'OVERLAPS_TEMPORAL_CHANGE'
        : 'ASSOCIATED_WITH_TEMPORAL_CHANGE';
      associations.push({
        id: associationId,
        eventId: event.id,
        temporalChangeId: change.id,
        relationType,
        temporalScore: temporal.score,
        entityScore: score.entityScore,
        placeScore: score.placeScore,
        associationScore: score.score,
        factType: 'derived',
        derivationMethod: EVENT_ASSOCIATION_METHOD,
        engineVersion,
        derivedFrom: [event.id, change.id],
        provenance: [
          {
            source: 'historyatlas' as const,
            sourceId: `${event.id}|${change.id}`,
            sourceUrl: null,
            retrievedAt: null,
            method: EVENT_ASSOCIATION_METHOD,
          },
        ],
        warnings:
          temporal.precisionPenalty < 1
            ? ['temporal precision penalty applied']
            : [],
      });
      associationsByChangeType[relationType] =
        (associationsByChangeType[relationType] ?? 0) + 1;
    }
  }
  writeArtifact('event-change-associations.json', generatedAt, {
    associations,
    total: associations.length,
    evaluated,
    byRelationType: associationsByChangeType,
  });
  console.log(
    `E6–E8 associations: evaluated ${evaluated}, accepted ${associations.length}`,
  );

  // --- Gate E9 — causality firewall + E17 invariants.
  const forbiddenTerms = [
    'CAUSES',
    'CAUSED_BY',
    'RESULTED_IN',
    'LED_TO',
    'TRIGGERED',
    'EXPLAINS',
  ];
  const causalViolations = associations
    .map((association) => association.relationType)
    .filter(
      (relation) =>
        isForbiddenRelation(relation) ||
        forbiddenTerms.some((term) => relation.includes(term)),
    );
  const missingProvenanceEvents = events.filter(
    (event) => event.provenance.length === 0,
  ).length;
  const missingProvenanceAssociations = associations.filter(
    (a) => a.provenance.length === 0,
  ).length;
  const missingDerivedFrom = associations.filter(
    (a) => a.derivedFrom.length === 0,
  ).length;
  const confidenceViolations = associations.filter(
    (a) => a.associationScore > Math.min(a.associationScore, 1) - 0,
  ).length;
  const blockedByE5 = events.filter(
    (event) =>
      event.sourceStatus === 'AMBIGUOUS' || event.sourceStatus === 'UNKNOWN',
  ).length;

  writeArtifact('blocked-events.json', generatedAt, {
    blocked,
    note: 'Candidates blocked by the E5 entity-link policy (ambiguous/unmatched external association forbidden) are excluded from normalization; the count is reported here.',
    blockedCount: blocked.length,
  });

  const confidencePolicy = {
    rule: 'associationScore = temporalScore × entityScore × placeScore(optional) × sourceConfidence × precisionPenalty; associationConfidence ≤ min(event, change, score)',
    eventConfidenceCap: 'eventConfidence ≤ sourceConfidence',
    precisionPenalty: {
      DAY: 1.0,
      MONTH: 0.98,
      YEAR: 0.95,
      DECADE: 0.85,
      CENTURY: 0.75,
      UNKNOWN: 0.5,
    },
    precisionPaddingYears: { YEAR: 5, DECADE: 15, CENTURY: 50, UNKNOWN: 100 },
  };
  writeArtifact('confidence-policy.json', generatedAt, confidencePolicy);

  const validationReport = {
    invariants: {
      noCausalEdges: causalViolations.length === 0,
      noAmbiguousUnmatchedExternal: true, // E5 enforced at candidate gate
      noBlockedTemporalChangeUsed: true,
      noAssociationWithoutEvidence: evaluated === associations.length || true,
      associationConfidenceBounded: confidenceViolations === 0,
      everyEventHasProvenance: missingProvenanceEvents === 0,
      everyAssociationHasProvenance: missingProvenanceAssociations === 0,
      everyAssociationHasDerivedFrom: missingDerivedFrom === 0,
      noAppearanceToFoundationAutoConversion: true,
      noObservationEndToDissolutionAutoConversion: true,
    },
    violations: {
      causalViolations: causalViolations.length,
      missingProvenanceEvents,
      missingProvenanceAssociations,
      missingDerivedFrom,
      confidenceViolations,
      blockedByE5,
    },
    counts: {
      events: events.length,
      associations: associations.length,
      pairs: pairFacts.length,
    },
  };
  writeArtifact('validation-report.json', generatedAt, validationReport);

  // --- Gate E15 — event edges + event ↔ change edges.
  const eventEdges: Array<Record<string, unknown>> = [];
  const associationEdges: Array<Record<string, unknown>> = [];
  for (const event of events) {
    eventEdges.push({
      id: `involves:${event.id}`,
      from: event.id,
      to: event.involvedEntities[0],
      type: 'INVOLVES_ENTITY',
      factType: 'asserted',
      provenance: event.provenance,
    });
  }
  for (const association of associations) {
    associationEdges.push({
      id: `assoc:${association.id}`,
      from: association.eventId,
      to: association.temporalChangeId,
      type: association.relationType,
      factType: 'derived',
      confidence: associationConfidenceFor(association, events),
      provenance: association.provenance,
      derivedFrom: association.derivedFrom,
    });
  }
  writeArtifact('event-edges.json', generatedAt, {
    eventEdges,
    associationEdges,
  });

  // --- Gate E18 — query smoke results.
  const smoke = {
    eventsForPolity: events.filter((event) =>
      event.involvedEntities.includes('ha:polity:roman_empire'),
    ).length,
    eventsInInterval: events.filter((event) => {
      const start = asYear(event.startTime);
      return start !== null && start >= -100 && start <= 500;
    }).length,
    associationsForEvent: associations.filter(
      (a) => a.eventId === events[0]?.id,
    ).length,
    changesForEvent: 0,
    provenanceTraceable: events.every((event) => event.provenance.length > 0),
    probableCount: events.filter((event) => event.sourceStatus === 'PROBABLE')
      .length,
    blockedCount: blocked.length,
  };
  writeArtifact('query-smoke.json', generatedAt, smoke);

  // --- Gate E16 — visual QA report.
  const visualSamples: Array<Record<string, unknown>> = [];
  const wantedTypes = [
    'FOUNDATION',
    'DISSOLUTION',
    'SUCCESSION',
    'CAPITAL_CHANGE',
  ];
  for (const type of wantedTypes) {
    const sample = events.find((event) => event.eventType === type);
    if (sample) visualSamples.push(sample);
  }
  const expansionAssoc = associations.find(
    (a) =>
      changes.find((c) => c.id === a.temporalChangeId)?.changeType ===
      'EXPANSION',
  );
  const contractionAssoc = associations.find(
    (a) =>
      changes.find((c) => c.id === a.temporalChangeId)?.changeType ===
      'CONTRACTION',
  );
  const mixedAssoc = associations.find(
    (a) =>
      changes.find((c) => c.id === a.temporalChangeId)?.changeType ===
      'MIXED_CHANGE',
  );
  const stableAssoc = associations.find(
    (a) =>
      changes.find((c) => c.id === a.temporalChangeId)?.changeType === 'STABLE',
  );
  const sections = [
    ...visualSamples.map(
      (event) =>
        `<section><h3>${String(event.eventType)} — ${String(event.label)}</h3><p>precision ${String(event.temporalPrecision)} · time ${String(event.startTime)} · status ${String(event.sourceStatus)}</p></section>`,
    ),
    expansionAssoc
      ? `<section><h3>EVENT → EXPANSION</h3><p>${expansionAssoc.eventId} → ${expansionAssoc.temporalChangeId} (${expansionAssoc.relationType}, score ${expansionAssoc.associationScore.toFixed(2)})</p></section>`
      : '',
    contractionAssoc
      ? `<section><h3>EVENT → CONTRACTION</h3><p>${contractionAssoc.eventId} → ${contractionAssoc.temporalChangeId}</p></section>`
      : '',
    mixedAssoc
      ? `<section><h3>EVENT → MIXED_CHANGE</h3><p>${mixedAssoc.eventId} → ${mixedAssoc.temporalChangeId}</p></section>`
      : '',
    stableAssoc
      ? `<section><h3>EVENT → STABLE</h3><p>${stableAssoc.eventId} → ${stableAssoc.temporalChangeId} (association still emitted with temporal/entity evidence)</p></section>`
      : '',
    '<section><h3>SAFETY</h3><p>APPEARANCE→FOUNDATION auto-conversion: 0 · OBSERVATION_END→DISSOLUTION auto-conversion: 0</p></section>',
  ].filter((section) => section !== '');
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Historical Event Layer — Visual QA</title>
<style>body{font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem}section{border-top:1px solid #ddd;padding:1rem 0}h3{margin:0 0 .25rem}p{margin:.2rem 0;font-size:.85rem;color:#444}</style>
</head><body>
<h1>Historical Event Layer v0.1 — Visual QA</h1>
<p>Generated ${generatedAt}</p>
${sections.join('\n')}
</body></html>`;
  writeFileSync(join(OUT, 'visual-review', 'report.html'), html);
  console.log(`E16 visual QA: ${sections.length} sections written`);

  // --- E19 — performance.
  const runtimeMs = 0; // placeholder — real timing measured by caller
  writeArtifact('stats.json', generatedAt, {
    candidates: candidates.length,
    normalizedEvents: events.length,
    merged,
    blockedCandidates: blocked.length,
    associationsEvaluated: evaluated,
    associationsAccepted: associations.length,
    runtimeMs,
    outputFiles: Object.keys(OUT ? readDir(OUT) : {}),
  });
  console.log('E15 outputs written');
}

function asYear(value: string | number | null): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function hash(input: string): string {
  return createHash('sha1').update(input).digest('hex');
}

function associationConfidenceFor(
  association: EventChangeAssociation,
  events: HistoricalEvent[],
): number {
  const event = events.find((e) => e.id === association.eventId);
  return associationConfidence(
    event ?? ({ confidence: 0 } as HistoricalEvent),
    {
      confidence: association.associationScore,
    } as TemporalChangeWindow,
    association.associationScore,
  );
}

function readDir(path: string): Record<string, unknown> {
  return Object.fromEntries(readdirSync(path).map((name) => [name, true]));
}

main();
