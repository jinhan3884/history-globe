/**
 * WO-N4 — Entity–Time union contexts (HistoricalContext).
 *
 * For each PoC entity (data/change-cause/poc-sample.json) one context per
 * consecutive observation-interval segment [y_i, y_{i+1}] of that entity
 * (single-year entity → [y, y]). Contexts are UNION merges: a fact from any
 * single stream survives.
 *
 * Streams:
 *   KG   — K2 changes (temporal-change-facts), K3 events, K4 relationships,
 *          K5 patterns (via data/ui-index/entity-patterns.json, the derived
 *          per-entity index of data/knowledge/patterns/patterns.json), and
 *          spatial states from the KG nodes.
 *   WIKI — Wikipedia History passages from the entity's N3 research cases.
 *   WD   — Wikidata statements from the entity's N3 research cases.
 *
 * Outputs:
 *   data/research/entity-time/<slug>/<safe context_id>.json
 *   data/research/entity-time/<slug>/index.json
 *   data/research/entity-time/index.json
 *
 * Deterministic; no network.
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Input types (only the fields actually consumed; inputs arrive via JSON.parse)
// ---------------------------------------------------------------------------

interface EntityRow {
  entityId: string;
  name: string;
}

interface SpatialNode {
  id: string;
  type: string;
  properties: {
    year: number;
    entityId: string;
    geometryRefs?: string[];
  } | null;
}

interface K2Fact {
  id: string;
  polityId: string;
  fromStateId: string;
  toStateId: string;
  fromTime: number | null;
  toTime: number | null;
  changeType: string;
  areaBeforeKm2: number | null;
  areaAfterKm2: number | null;
  addedAreaKm2: number | null;
  lostAreaKm2: number | null;
  netAreaChangeKm2: number | null;
  netAreaChangePct: number | null;
}

interface K3Event {
  id: string;
  label: string;
  eventType: string;
  startTime: number | null;
  involvedEntities: string[];
}

interface K4Relationship {
  id: string;
  fromId: string;
  toId: string;
  relationType: string;
  temporalPrecision: string | null;
  validAt?: number | null;
  validFrom?: number | null;
  validTo?: number | null;
}

interface EntityKnowledge {
  entityId: string;
  wikipedia?: { summary?: string; url?: string } | null;
}

interface Passage {
  passage_id?: string;
  section_title: string;
  section_anchor: string;
  text: string;
  source_url: string | null;
}

interface CaseFact {
  fact_id: string;
  fact_type: string;
  predicate: string;
  value: string;
  qualifiers: string[];
  references: number;
}

interface ResearchCase {
  case_id: string;
  entity_id: string;
  interval: { from: number | null; to: number | null };
  change_ids: string[];
  case_kind: string;
  passages: Passage[];
  historical_facts: CaseFact[];
}

interface PocRow {
  change_id: string;
  entity_id: string;
  ref_year: number;
}

interface N2Row {
  change_id: string;
  classification: string;
}

// Output types ---------------------------------------------------------------

interface ContextRelationship {
  id: string;
  fromId: string;
  toId: string;
  relationType: string;
  validAt: number | null;
  validFrom: number | null;
  validTo: number | null;
}

interface HistoricalContext {
  context_id: string;
  entity_id: string;
  entity_name: string;
  interval: { from: number; to: number };
  language: 'en';
  kg: {
    spatialStates: Array<{ id: string; year: number; areaKm2: number | null }>;
    changes: Array<{
      change_id: string;
      changeType: string;
      metrics: {
        areaBeforeKm2: number | null;
        areaAfterKm2: number | null;
        addedAreaKm2: number | null;
        lostAreaKm2: number | null;
        netAreaChangeKm2: number | null;
        netAreaChangePct: number | null;
      };
    }>;
    events: Array<{ id: string; label: string; eventType: string; startTime: number | null; involvedEntities: string[] }>;
    relationships: ContextRelationship[];
    patterns: Array<{ id: string; summary: string }>;
    historicalStatusLine: string | null;
  };
  wikipedia: Array<{ section_title: string; anchor: string; text: string; source_url: string | null }>;
  wikidata: Array<{ fact_id: string; predicate: string; value: string; qualifiers: string[]; references: number }>;
  classification: 'DATASET_BOUNDARY' | 'HISTORICAL_TRANSITION';
  source_coverage: Array<{ stream: string; disposition: string; counts: Record<string, number> }>;
  change_ids: string[];
}

interface ContextIndexRow {
  context_id: string;
  interval: { from: number; to: number };
  classification: string;
  file: string;
}

// ---------------------------------------------------------------------------

function pushToMap<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const arr = m.get(k);
  if (arr) arr.push(v);
  else m.set(k, [v]);
}

/** First sentence of a summary (heuristic: sentence enders followed by a
 *  space + uppercase / opening quote / bracket, or end of text). */
function firstSentence(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = text.match(/^.*?[.!?](?=\s+(?:[A-Z"''(\[]|$))/s);
  return (m ? m[0] : text).trim();
}

/** Filename-safe projection of a context_id (contains ':' and '-' signs). */
function safeFileName(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]/g, '_');
}


function main(): void {
  const readJson = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));

  // ---- Load inputs --------------------------------------------------------
  const entities = (readJson('data/entities.json') as { entities: EntityRow[] }).entities;
  const nameByEntity = new Map<string, string>(entities.map((e) => [e.entityId, e.name]));

  const kgNodes = (readJson('data/kg/nodes.json') as { nodes: SpatialNode[] }).nodes;
  const yearsByEntity = new Map<string, number[]>();
  const statesByEntity = new Map<string, SpatialNode[]>();
  for (const n of kgNodes) {
    if (n.type !== 'spatial_state' || !n.properties) continue;
    pushToMap(statesByEntity, n.properties.entityId, n);
    pushToMap(yearsByEntity, n.properties.entityId, n.properties.year);
  }
  for (const [k, v] of statesByEntity) statesByEntity.set(k, [...v].sort((a, b) => a.properties!.year - b.properties!.year));
  for (const [k, v] of yearsByEntity) yearsByEntity.set(k, [...new Set(v)].sort((a, b) => a - b));

  const k2Facts = (readJson('data/knowledge/temporal-change/temporal-change-facts.json') as { data: { facts: K2Fact[] } }).data.facts;
  const k2ByEntity = new Map<string, K2Fact[]>();
  for (const f of k2Facts) pushToMap(k2ByEntity, f.polityId, f);

  const k3Events = (readJson('data/knowledge/events/events.json') as { data: { events: K3Event[] } }).data.events;
  const k3ByEntity = new Map<string, K3Event[]>();
  for (const e of k3Events) for (const eid of e.involvedEntities ?? []) pushToMap(k3ByEntity, eid, e);

  const k4Rels = (readJson('data/knowledge/relationships/relationships.json') as { data: { relationships: K4Relationship[] } }).data.relationships;
  const k4ByEntity = new Map<string, K4Relationship[]>();
  for (const r of k4Rels) {
    pushToMap(k4ByEntity, r.fromId, r);
    if (r.toId !== r.fromId) pushToMap(k4ByEntity, r.toId, r);
  }

  // K5: data/knowledge/patterns/patterns.json is a cloud placeholder that
  // fails to hydrate in this workspace; the derived per-entity index
  // data/ui-index/entity-patterns.json carries the same pattern records
  // (id/patternType/startTime/endTime/summary) keyed by entity.
  const patternsByEntity = (readJson('data/ui-index/entity-patterns.json') as {
    data: { byEntity: Record<string, Array<{ id: string; summary?: string }>> };
  }).data.byEntity;

  const knowledgeByEntity = (readJson('data/knowledge/entities-knowledge.json') as { knowledge: Record<string, EntityKnowledge> }).knowledge;

  const pocRows = (readJson('data/change-cause/poc-sample.json') as { sample: PocRow[] }).sample;
  const pocByEntity = new Map<string, PocRow[]>();
  for (const row of pocRows) pushToMap(pocByEntity, row.entity_id, row);

  const n2ByChangeId = new Map<string, string>(
    (readJson('data/change-cause/n2-classification.json') as { table: N2Row[] }).table.map((r) => [r.change_id, r.classification]),
  );

  const n3Cases: ResearchCase[] = [];
  const casesDir = 'data/research/cases';
  for (const d of readdirSync(casesDir, { withFileTypes: true })) {
    if (!d.isFile() || !d.name.endsWith('.json') || d.name === 'index.json') continue;
    const c = readJson(join(casesDir, d.name)) as ResearchCase;
    if (c?.entity_id && c.case_id) n3Cases.push(c);
  }
  const casesByEntity = new Map<string, ResearchCase[]>();
  for (const c of n3Cases) pushToMap(casesByEntity, c.entity_id, c);

  // Nearest K2 area for a spatial state (as either endpoint of some change).
  const areaByStateId = new Map<string, number>();
  for (const f of k2Facts) {
    if (f.areaBeforeKm2 != null && !areaByStateId.has(f.fromStateId)) areaByStateId.set(f.fromStateId, f.areaBeforeKm2);
    if (f.areaAfterKm2 != null && !areaByStateId.has(f.toStateId)) areaByStateId.set(f.toStateId, f.areaAfterKm2);
  }

  // ---- Build contexts -----------------------------------------------------
  mkdirSync('data/research/entity-time', { recursive: true });

  const rootEntities: Array<{
    entity_id: string;
    slug: string;
    entity_name: string;
    contextCount: number;
    contexts: ContextIndexRow[];
  }> = [];
  let contextCount = 0;

  for (const entityId of [...pocByEntity.keys()].sort()) {
    const slug = entityId.split(':').pop() ?? entityId;
    const entityName = nameByEntity.get(entityId) ?? entityId;

    // Observation years: KG spatial-state slice years; fall back to PoC
    // reference years if the entity has no spatial states in the KG.
    let years = yearsByEntity.get(entityId);
    if (!years || years.length === 0) {
      years = [...new Set((pocByEntity.get(entityId) ?? []).map((r) => r.ref_year))].sort((a, b) => a - b);
    }
    if (years.length === 0) continue;

    // Consecutive (from, to) segments; a single-year entity yields [y, y].
    const segments: Array<{ from: number; to: number }> = [];
    for (let i = 0; i + 1 < years.length; i++) segments.push({ from: years[i]!, to: years[i + 1]! });
    if (segments.length === 0) segments.push({ from: years[0]!, to: years[0]! });

    const entityCases = casesByEntity.get(entityId) ?? [];
    const entityK2 = k2ByEntity.get(entityId) ?? [];
    const entityK3 = k3ByEntity.get(entityId) ?? [];
    const entityK4 = k4ByEntity.get(entityId) ?? [];
    const entityPatterns = (patternsByEntity[entityId] ?? []).map((p) => ({ id: p.id, summary: p.summary ?? '' }));
    const historicalStatusLine = firstSentence(knowledgeByEntity[entityId]?.wikipedia?.summary);
    const entityStates = statesByEntity.get(entityId) ?? [];

    const entityIndex: ContextIndexRow[] = [];

    for (let segIdx = 0; segIdx < segments.length; segIdx++) {
      const seg = segments[segIdx]!;
      const contextId = `ctx:${slug}:${seg.from}-${seg.to}`;
      const fileName = safeFileName(contextId) + '.json';
      // Time-inside test (for events/relationships/spatial states).
      const inInterval = (y: number | null | undefined): boolean => y != null && y >= seg.from && y <= seg.to;
      // Segment ownership for grid-anchored records (K2 changes, N3 cases):
      // half-open [from, to) so a record anchored at an interior observation
      // year belongs to the segment STARTING there; only the entity's final
      // segment is closed at `to` (catches OBSERVATION_END at the last year).
      const isLastSegment = segIdx === segments.length - 1;
      const ownsAnchor = (y: number | null | undefined): boolean =>
        y != null && y >= seg.from && (y < seg.to || (isLastSegment && y <= seg.to));

      // --- KG stream ---
      // Boundary records fold into their interval: a K2 change spans exactly
      // one observation segment and belongs to the segment containing its
      // anchor year (fromTime; toTime for start-less appearance records).
      const segChanges = entityK2.filter((f) => ownsAnchor(f.fromTime ?? f.toTime));
      const changes = segChanges.map((f) => ({
        change_id: f.id,
        changeType: f.changeType,
        metrics: {
          areaBeforeKm2: f.areaBeforeKm2 ?? null,
          areaAfterKm2: f.areaAfterKm2 ?? null,
          addedAreaKm2: f.addedAreaKm2 ?? null,
          lostAreaKm2: f.lostAreaKm2 ?? null,
          netAreaChangeKm2: f.netAreaChangeKm2 ?? null,
          netAreaChangePct: f.netAreaChangePct ?? null,
        },
      }));

      const events = entityK3
        .filter((e) => inInterval(e.startTime))
        .map((e) => ({ id: e.id, label: e.label, eventType: e.eventType, startTime: e.startTime ?? null, involvedEntities: e.involvedEntities ?? [] }));

      const relationships: ContextRelationship[] = entityK4
        .filter((r) => {
          // Dated relationships only: validAt (point) or validFrom/validTo (span).
          const pts = [r.validAt, r.validFrom, r.validTo].filter((v): v is number => typeof v === 'number');
          return pts.length > 0 && pts.some((y) => y >= seg.from && y <= seg.to);
        })
        .map((r) => ({
          id: r.id,
          fromId: r.fromId,
          toId: r.toId,
          relationType: r.relationType,
          validAt: r.validAt ?? null,
          validFrom: r.validFrom ?? null,
          validTo: r.validTo ?? null,
        }));

      const spatialStates = entityStates
        .filter((s) => s.properties!.year >= seg.from && s.properties!.year <= seg.to)
        .map((s) => ({ id: s.id, year: s.properties!.year, areaKm2: areaByStateId.get(s.id) ?? null }));

      // --- Wikipedia / Wikidata streams (N3 cases mapped to this interval) ---
      const mappedCases = entityCases.filter((c) => ownsAnchor(c.interval?.from ?? c.interval?.to));

      const wikipedia: HistoricalContext['wikipedia'] = [];
      const seenPassage = new Set<string>();
      for (const c of mappedCases) {
        for (const p of c.passages ?? []) {
          const key = `${p.section_anchor}\u0000${p.text.slice(0, 80)}`;
          if (seenPassage.has(key)) continue;
          seenPassage.add(key);
          wikipedia.push({ section_title: p.section_title, anchor: p.section_anchor, text: p.text, source_url: p.source_url });
        }
      }

      const wikidata: HistoricalContext['wikidata'] = [];
      const seenStatement = new Set<string>();
      for (const c of mappedCases) {
        for (const f of c.historical_facts ?? []) {
          if (f.fact_type !== 'WIKIDATA_STATEMENT') continue;
          const key = `${f.predicate}=${f.value}`;
          if (seenStatement.has(key)) continue;
          seenStatement.add(key);
          wikidata.push({ fact_id: f.fact_id, predicate: f.predicate, value: f.value, qualifiers: f.qualifiers ?? [], references: f.references ?? 0 });
        }
      }

      // --- Classification per N2 ---
      const intervalRecordIds = new Set<string>([
        ...segChanges.map((f) => f.id),
        ...(pocByEntity.get(entityId) ?? []).filter((r) => ownsAnchor(r.ref_year)).map((r) => r.change_id),
      ]);
      const recordClassifications = [...intervalRecordIds].map((id) => n2ByChangeId.get(id)).filter((c): c is string => c != null);
      const classification: 'DATASET_BOUNDARY' | 'HISTORICAL_TRANSITION' =
        recordClassifications.length > 0 && recordClassifications.every((c) => c === 'DATASET_BOUNDARY')
          ? 'DATASET_BOUNDARY'
          : 'HISTORICAL_TRANSITION';

      // --- Coverage ledger (honest dispositions) ---
      const kgHasContent = spatialStates.length + changes.length + events.length + relationships.length + entityPatterns.length > 0;
      const source_coverage: HistoricalContext['source_coverage'] = [
        {
          stream: 'KG',
          disposition: kgHasContent ? 'USED' : 'INSPECTED_NO_RELEVANT_FACTS',
          counts: { spatialStates: spatialStates.length, changes: changes.length, events: events.length, relationships: relationships.length, patterns: entityPatterns.length },
        },
        {
          stream: 'WIKIPEDIA',
          disposition: wikipedia.length > 0 ? 'USED' : 'INSPECTED_NO_RELEVANT_FACTS',
          counts: { passages: wikipedia.length },
        },
        {
          stream: 'WIKIDATA',
          disposition: wikidata.length > 0 ? 'USED' : 'INSPECTED_NO_RELEVANT_FACTS',
          counts: { statements: wikidata.length },
        },
      ];

      const ctx: HistoricalContext = {
        context_id: contextId,
        entity_id: entityId,
        entity_name: entityName,
        interval: { from: seg.from, to: seg.to },
        language: 'en',
        kg: {
          spatialStates,
          changes,
          events,
          relationships,
          patterns: entityPatterns,
          historicalStatusLine,
        },
        wikipedia,
        wikidata,
        classification,
        source_coverage,
        change_ids: segChanges.map((f) => f.id),
      };

      const outDir = join('data/research/entity-time', slug);
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, fileName), JSON.stringify(ctx, null, 2) + '\n');
      entityIndex.push({ context_id: contextId, interval: { from: seg.from, to: seg.to }, classification, file: fileName });
      contextCount++;
    }

    writeFileSync(
      join('data/research/entity-time', slug, 'index.json'),
      JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), entity_id: entityId, entity_name: entityName, contexts: entityIndex }, null, 2) + '\n',
    );
    rootEntities.push({ entity_id: entityId, slug, entity_name: entityName, contextCount: entityIndex.length, contexts: entityIndex });
  }

  writeFileSync(
    'data/research/entity-time/index.json',
    JSON.stringify(
      {
        version: 1,
        generatedAt: new Date().toISOString(),
        pocEntityCount: rootEntities.length,
        contextCount,
        entities: rootEntities,
      },
      null,
      2,
    ) + '\n',
  );

  console.log(`entities: ${rootEntities.length}`);
  console.log(`unique contexts: ${contextCount}`);
}

main();
