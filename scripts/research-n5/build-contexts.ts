/**
 * WO-N5 — FULL Entity–Time union context inventory (HistoricalContext v2).
 *
 * Supersedes the PoC-coupled scripts/research-n4/build-contexts.ts scope:
 * iterates EVERY entity that has at least one spatial-state observation in
 * the KG (the production denominator), not only PoC entities.
 *
 * Per context the three streams are populated independently (UNION):
 *   KG        — spatial states, K2 changes, K3 events, K4 relationships,
 *               K5 patterns (via data/ui-index/entity-patterns.json; the
 *               data/knowledge/patterns/ tree is an unreadable cloud
 *               placeholder — recorded as such in the ledger).
 *   WIKIPEDIA — N5 corpus full section texts when available (preferred);
 *               otherwise N3 case passages (PoC entities); otherwise
 *               NOT_ATTEMPTED. Paragraph selection is temporal-scope based:
 *               dated paragraphs outside [from-40, to+40] are excluded with
 *               a recorded count; yearless paragraphs are kept (WO-N5 §4.2).
 *   WIKIDATA  — N5 corpus statements (no PID whitelist) filtered by the same
 *               interval scope; undated statements kept; otherwise N3 case
 *               facts; otherwise NOT_ATTEMPTED.
 *
 * A previously verified narrative is carried over only when the context's
 * union content is byte-identical to the previous version (evidence
 * fingerprint); otherwise the context is marked for (re)authoring.
 *
 * Usage: npx tsx scripts/research-n5/build-contexts.ts [--limit N]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
interface EntityRow { entityId: string; name: string; matchStatus?: string }

// ---------------------------------------------------------------------------
// Inputs (fields actually consumed; JSON.parse'd)
// ---------------------------------------------------------------------------
interface Main {
  entities: number;
  contexts: number;
  carriedOver: number;
  needsAuthoring: number;
}
interface SpatialNode {
  id: string;
  type: string;
  properties?: { entityId: string; year: number };
}

interface K2Fact {
  id: string;
  polityId: string;
  changeType: string;
  fromTime?: number | null;
  toTime?: number | null;
  fromStateId?: string;
  toStateId?: string;
  areaBeforeKm2?: number | null;
  areaAfterKm2?: number | null;
  addedAreaKm2?: number | null;
  lostAreaKm2?: number | null;
  netAreaChangeKm2?: number | null;
  netAreaChangePct?: number | null;
}

interface K3Event {
  id: string;
  label: string;
  eventType: string;
  startTime?: number | null;
  involvedEntities?: string[];
}

interface K4Relationship {
  id: string;
  fromId: string;
  toId: string;
  relationType: string;
  validAt?: number | null;
  validFrom?: number | null;
  validTo?: number | null;
}

interface CasePassage {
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
  qualifiers?: string[];
  references?: number;
}

interface ResearchCase {
  case_id: string;
  entity_id: string;
  interval?: { from: number; to: number };
  passages?: CasePassage[];
  historical_facts?: CaseFact[];
}

interface CorpusArticle {
  title: string;
  sourceUrl: string;
  primary: boolean;
  sections: Array<{ level: number; line: string; anchor: string; text: string | null }>;
  status: string;
  reason: string | null;
}

interface CorpusStatement {
  fact_id: string;
  predicate: string;
  value: string;
  qualifiers?: string[];
  references?: number;
  valid_from?: number | null;
  valid_to?: number | null;
}

interface SourceCorpus {
  version: 1;
  entityId: string;
  slug: string;
  entityName: string;
  wikipedia: CorpusArticle[];
  wikidata:
    | { status: string; reason: string | null; statements: CorpusStatement[] }
    | { status: string; reason: string; statements: CorpusStatement[] };
}

// Output ---------------------------------------------------------------------

interface ContextRelationship { id: string; fromId: string; toId: string; relationType: string; validAt: number | null; validFrom: number | null; validTo: number | null }

interface StreamLedger {
  stream: 'KG' | 'WIKIPEDIA' | 'WIKIDATA';
  disposition: string;
  reason: string | null;
  counts: Record<string, number>;
}

interface HistoricalContext {
  version: 2;
  context_id: string;
  entity_id: string;
  entity_name: string;
  interval: { from: number; to: number };
  language: 'en';
  kg: {
    spatialStates: Array<{ id: string; year: number; areaKm2: number | null }>;
    changes: Array<{ change_id: string; changeType: string; metrics: Record<string, number | null> }>;
    events: Array<{ id: string; label: string; eventType: string; startTime: number | null; involvedEntities: string[] }>;
    relationships: ContextRelationship[];
    patterns: Array<{ id: string; summary: string }>;
    historicalStatusLine: string | null;
  };
  wikipedia: Array<{ section_title: string; anchor: string; text: string; source_url: string | null }>;
  wikidata: Array<{ fact_id: string; predicate: string; value: string; qualifiers: string[]; references: number }>;
  classification: 'DATASET_BOUNDARY' | 'HISTORICAL_TRANSITION';
  source_coverage: StreamLedger[];
  change_ids: string[];
  narrative_text?: string | null;
  narrative_headline?: string | null;
  verification_passed?: boolean;
  completion_status?: string;
}

// ---------------------------------------------------------------------------

const SOURCES_DIR = 'data/research/n5/sources';
const ET_DIR = 'data/research/entity-time';
/** Paragraph/section temporal scope tolerance around the context interval. */
const SCOPE_HALF_WIDTH = 40;

function pushToMap<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}

function firstSentence(text: string | null | undefined): string | null {
  const m = /(.+?[.!?])(?:\s+[A-Z"“(\[]|$)/s.exec(text ?? '');
  return m ? m[1]! : (text ?? null);
}

function safeFileName(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]/g, '_');
}

function yearTokens(text: string): number[] {
  const out: number[] = [];
  for (const match of text.matchAll(/\b(\d{3,4})\s*(?:BCE?|AD|CE)?\b/gi)) {
    const n = Number(match[1]);
    if (n >= 100 && n <= 2100) out.push(n);
  }
  return out;
}

/** Temporal-scope passage selection (WO-N5 §4.2).
 *
 *  Section level: a section whose dated span lies entirely outside
 *  [from-40, to+40] is dropped with a recorded count. Inside a relevant
 *  section the text is segmented into sentence groups (the MediaWiki HTML
 *  strip carries no paragraph breaks); a group is kept when it bears a year
 *  in scope or no year at all (ongoing/background), and dropped with a
 *  recorded count when its years all lie outside the scope. */
function sectionYearSpan(text: string): { min: number; max: number } | null {
  const years = yearTokens(text);
  if (years.length === 0) return null;
  return { min: Math.min(...years), max: Math.max(...years) };
}

function sentenceGroups(text: string): string[] {
  const sentences = text
    .replace(/([.!?])\s+(?=[A-ZÀ-ÖØ-Þ"“([])/g, '$1\u0001')
    .split('\u0001')
    .map((s) => s.trim())
    .filter(Boolean);
  const groups: string[] = [];
  for (let i = 0; i < sentences.length; i += 4) {
    const group = sentences.slice(i, i + 4).join(' ');
    if (group.length > 0) groups.push(group);
  }
  return groups;
}

function selectParagraphs(
  text: string,
  from: number,
  to: number,
  ledger: { inScope: number; outOfScope: number; yearless: number },
): string[] {
  const span = sectionYearSpan(text);
  if (span && (span.max < from - SCOPE_HALF_WIDTH || span.min > to + SCOPE_HALF_WIDTH)) {
    ledger.outOfScope += 1;
    return [];
  }
  const kept: string[] = [];
  for (const group of sentenceGroups(text)) {
    const years = yearTokens(group);
    if (years.length === 0) {
      ledger.yearless += 1;
      kept.push(group);
      continue;
    }
    if (years.some((y) => y >= from - SCOPE_HALF_WIDTH && y <= to + SCOPE_HALF_WIDTH)) {
      ledger.inScope += 1;
      kept.push(group);
    } else {
      ledger.outOfScope += 1;
    }
  }
  return kept;
}

interface Main {
  contexts: number;
  carriedOver: number;
  needsAuthoring: number;
}

function main(): Main {
  const readJson = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));
  const entities = (readJson('data/entities.json') as { entities: EntityRow[] }).entities;
  const nameByEntity = new Map(entities.map((e) => [e.entityId, e.name]));
  const matchStatusByEntity = new Map(entities.map((e) => [e.entityId, e.matchStatus]));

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

  const patternsByEntity = (readJson('data/ui-index/entity-patterns.json') as {
    data: { byEntity: Record<string, Array<{ id: string; summary?: string }>> };
  }).data.byEntity;

  const knowledgeByEntity = (readJson('data/knowledge/entities-knowledge.json') as { knowledge: Record<string, { wikipedia?: { summary?: string } | null }> }).knowledge;

  const n2ByChangeId = new Map<string, string>(
    (readJson('data/change-cause/n2-classification.json') as { table: Array<{ change_id: string; classification: string }> }).table.map((r) => [r.change_id, r.classification]),
  );

  const n3Cases: ResearchCase[] = [];
  const casesDir = 'data/research/cases';
  if (existsSync(casesDir)) {
    for (const d of readdirSync(casesDir, { withFileTypes: true })) {
      if (!d.isFile() || !d.name.endsWith('.json') || d.name === 'index.json') continue;
      const c = readJson(join(casesDir, d.name)) as ResearchCase;
      if (c?.entity_id && c.case_id) n3Cases.push(c);
    }
  }
  const casesByEntity = new Map<string, ResearchCase[]>();
  for (const c of n3Cases) pushToMap(casesByEntity, c.entity_id, c);

  const corporaByEntity = new Map<string, SourceCorpus>();
  if (existsSync(SOURCES_DIR)) {
    for (const f of readdirSync(SOURCES_DIR)) {
      if (!f.endsWith('.json')) continue;
      const corpus = readJson(join(SOURCES_DIR, f)) as SourceCorpus;
      corporaByEntity.set(corpus.entityId, corpus);
    }
  }

  const areaByStateId = new Map<string, number>();
  for (const f of k2Facts) {
    if (f.areaBeforeKm2 != null && f.fromStateId && !areaByStateId.has(f.fromStateId)) areaByStateId.set(f.fromStateId, f.areaBeforeKm2);
    if (f.areaAfterKm2 != null && f.toStateId && !areaByStateId.has(f.toStateId)) areaByStateId.set(f.toStateId, f.areaAfterKm2);
  }

  mkdirSync(ET_DIR, { recursive: true });
  const result: Main = { entities: 0, contexts: 0, carriedOver: 0, needsAuthoring: 0 };
  const rootEntities: Array<{ entity_id: string; slug: string; entity_name: string; contextCount: number; contexts: Array<{ context_id: string; interval: { from: number; to: number }; classification: string; file: string }> }> = [];
  // Production denominator: every entity with at least one spatial observation.
  const entityIds = [...yearsByEntity.keys()].sort();

  for (const entityId of entityIds) {
    const slug = entityId.split(':').pop() ?? entityId;
    const entityName = nameByEntity.get(entityId) ?? entityId;
    const years = yearsByEntity.get(entityId)!;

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
    // Mapping-quality gate: only CONFIRMED entity mappings may feed the
    // authoring union. Probable/ambiguous/unmatched rows carry wrong-page
    // risk (e.g. ache → "Pain"); their corpora stay quarantined via the
    // ledger until mapping overrides land (WO-N5 §1.2).
    const corpusRaw = corporaByEntity.get(entityId) ?? null;
    const corpus =
      corpusRaw && (matchStatusByEntity.get(entityId) ?? 'unmatched') === 'confirmed'
        ? corpusRaw
        : null;
    const corpusQuarantined = corpusRaw !== null && corpus === null;

    const entityIndex: Array<{ context_id: string; interval: { from: number; to: number }; classification: string; file: string }> = [];

    for (let segIdx = 0; segIdx < segments.length; segIdx++) {
      const seg = segments[segIdx]!;
      const contextId = `ctx:${slug}:${seg.from}-${seg.to}`;
      const fileName = safeFileName(contextId) + '.json';
      const inInterval = (y: number | null | undefined): boolean => y != null && y >= seg.from && y <= seg.to;
      const isLastSegment = segIdx === segments.length - 1;
      const ownsAnchor = (y: number | null | undefined): boolean =>
        y != null && y >= seg.from && (y < seg.to || (isLastSegment && y <= seg.to));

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
          const pts = [r.validAt, r.validFrom, r.validTo].filter((v): v is number => typeof v === 'number');
          return pts.some((y) => y >= seg.from && y <= seg.to);
        })
        .map((r) => ({ id: r.id, fromId: r.fromId, toId: r.toId, relationType: r.relationType, validAt: r.validAt ?? null, validFrom: r.validFrom ?? null, validTo: r.validTo ?? null }));

      const spatialStates = entityStates
        .filter((s) => s.properties!.year >= seg.from && s.properties!.year <= seg.to)
        .map((s) => ({ id: s.id, year: s.properties!.year, areaKm2: areaByStateId.get(s.id) ?? null }));

      // --- WIKIPEDIA stream (N5 corpus preferred, N3 case fallback) ---
      const wikipedia: HistoricalContext['wikipedia'] = [];
      const seenPassage = new Set<string>();
      let wikiDisposition: string;
      let wikiReason: string | null = null;
      const wikiCounts: Record<string, number> = {};
      if (corpus && corpus.wikipedia.length > 0) {
        for (const article of corpus.wikipedia) {
          const paraLedger = { inScope: 0, outOfScope: 0, yearless: 0 };
          for (const section of article.sections) {
            if (!section.text) continue;
            const paras = selectParagraphs(section.text, seg.from, seg.to, paraLedger);
            for (const text of paras) {
              const key = `${article.title}\u0000${text.slice(0, 80)}`;
              if (seenPassage.has(key)) continue;
              seenPassage.add(key);
              wikipedia.push({ section_title: `${article.title} — ${section.line}`, anchor: section.anchor, text, source_url: article.sourceUrl });
            }
          }
          if (paraLedger.outOfScope > 0) {
            wikiCounts[`${article.title}:outOfScopeParagraphs`] = paraLedger.outOfScope;
          }
          if (paraLedger.inScope > 0 || paraLedger.yearless > 0) {
            wikiCounts[`${article.title}:inScopeParagraphs`] = paraLedger.inScope + paraLedger.yearless;
          }
        }
        const fetched = corpus.wikipedia.filter((a) => a.status === 'FETCHED');
        wikiDisposition = wikipedia.length > 0 ? 'USED' : fetched.length > 0 ? 'INSPECTED_NO_RELEVANT_FACTS' : 'UNAVAILABLE_AFTER_ATTEMPT';
        wikiReason = wikipedia.length > 0 ? null : fetched.length > 0 ? 'sections fetched but no paragraphs in temporal scope' : (corpus.wikipedia.find((a) => a.reason)?.reason ?? 'retrieval unavailable');
      } else if (entityCases.length > 0) {
        const mappedCases = entityCases.filter((c) => ownsAnchor(c.interval?.from ?? c.interval?.to));
        for (const c of mappedCases) {
          for (const p of c.passages ?? []) {
            const key = `${p.section_anchor}\u0000${p.text.slice(0, 80)}`;
            if (seenPassage.has(key)) continue;
            seenPassage.add(key);
            wikipedia.push({ section_title: p.section_title, anchor: p.section_anchor, text: p.text, source_url: p.source_url });
          }
        }
        wikiDisposition = wikipedia.length > 0 ? 'USED' : 'INSPECTED_NO_RELEVANT_FACTS';
        wikiReason = wikipedia.length > 0 ? null : 'N3 research cases exist but no passages map to this interval';
        wikiCounts.n3Passages = wikipedia.length;
      } else {
        wikiDisposition = corpusQuarantined ? 'AMBIGUOUS_MAPPING' : 'NOT_ATTEMPTED';
        wikiReason = corpusQuarantined
          ? 'entity mapping is not CONFIRMED — corpus quarantined until mapping override'
          : 'no N5 source corpus and no N3 case for this entity';
      }
      wikiCounts.passages = wikipedia.length;

      // --- WIKIDATA stream (N5 corpus preferred, N3 case fallback) ---
      const wikidata: HistoricalContext['wikidata'] = [];
      const seenStatement = new Set<string>();
      let wdDisposition: string;
      let wdReason: string | null = null;
      const wdCounts: Record<string, number> = {};
      let wdOutOfScope = 0;
      if (corpus) {
        for (const s of corpus.wikidata.statements) {
          const datedFrom = s.valid_from ?? null;
          const datedTo = s.valid_to ?? datedFrom;
          if (datedFrom !== null && datedTo !== null) {
            const overlaps = datedFrom <= seg.to + SCOPE_HALF_WIDTH && datedTo >= seg.from - SCOPE_HALF_WIDTH;
            if (!overlaps) {
              wdOutOfScope += 1;
              continue;
            }
          }
          const key = `${s.predicate}=${s.value}`;
          if (seenStatement.has(key)) continue;
          seenStatement.add(key);
          wikidata.push({ fact_id: s.fact_id, predicate: s.predicate, value: s.value, qualifiers: s.qualifiers ?? [], references: s.references ?? 0 });
        }
        wdCounts.outOfScopeStatements = wdOutOfScope;
        wdDisposition = wikidata.length > 0 ? 'USED' : corpus.wikidata.status === 'FETCHED' ? 'INSPECTED_NO_RELEVANT_FACTS' : corpus.wikidata.status;
        wdReason = wikidata.length > 0 ? null : corpus.wikidata.reason;
        wdCounts.statements = wikidata.length;
      } else if (entityCases.length > 0) {
        const mappedCases = entityCases.filter((c) => ownsAnchor(c.interval?.from ?? c.interval?.to));
        for (const c of mappedCases) {
          for (const f of c.historical_facts ?? []) {
            if (f.fact_type !== 'WIKIDATA_STATEMENT') continue;
            const key = `${f.predicate}=${f.value}`;
            if (seenStatement.has(key)) continue;
            seenStatement.add(key);
            wikidata.push({ fact_id: f.fact_id, predicate: f.predicate, value: f.value, qualifiers: f.qualifiers ?? [], references: f.references ?? 0 });
          }
        }
        wdDisposition = wikidata.length > 0 ? 'USED' : 'INSPECTED_NO_RELEVANT_FACTS';
        wdReason = wikidata.length > 0 ? null : 'N3 research cases exist but no statements map to this interval';
        wdCounts.statements = wikidata.length;
      } else {
        wdDisposition = corpusQuarantined ? 'AMBIGUOUS_MAPPING' : 'NOT_ATTEMPTED';
        wdReason = corpusQuarantined
          ? 'entity mapping is not CONFIRMED — corpus quarantined until mapping override'
          : 'no N5 source corpus and no N3 case for this entity';
      }

      // --- Classification per N2 ---
      const intervalRecordIds = new Set<string>(segChanges.map((f) => f.id));
      const recordClassifications = [...intervalRecordIds].map((id) => n2ByChangeId.get(id)).filter((c): c is string => c != null);
      const classification: 'DATASET_BOUNDARY' | 'HISTORICAL_TRANSITION' =
        recordClassifications.length > 0 && recordClassifications.every((c) => c === 'DATASET_BOUNDARY')
          ? 'DATASET_BOUNDARY'
          : 'HISTORICAL_TRANSITION';

      const kgHasContent = spatialStates.length + changes.length + events.length + relationships.length + entityPatterns.length > 0;
      const source_coverage: StreamLedger[] = [
        {
          stream: 'KG',
          disposition: kgHasContent ? 'USED' : 'INSPECTED_NO_RELEVANT_FACTS',
          reason: kgHasContent ? null : 'no spatial states, changes, events, relationships or patterns in this interval',
          counts: { spatialStates: spatialStates.length, changes: changes.length, events: events.length, relationships: relationships.length, patterns: entityPatterns.length },
        },
        { stream: 'WIKIPEDIA', disposition: wikiDisposition, reason: wikiReason, counts: wikiCounts },
        { stream: 'WIKIDATA', disposition: wdDisposition, reason: wdReason, counts: wdCounts },
      ];

      const ctx: HistoricalContext = {
        version: 2,
        context_id: contextId,
        entity_id: entityId,
        entity_name: entityName,
        interval: { from: seg.from, to: seg.to },
        language: 'en',
        kg: { spatialStates, changes, events, relationships, patterns: entityPatterns, historicalStatusLine },
        wikipedia,
        wikidata,
        classification,
        source_coverage,
        change_ids: segChanges.map((f) => f.id),
      };

      // Carry over a prior verified narrative ONLY when the union content is
      // unchanged (WO-N5 §10.4 invalidation rule).
      const oldPath = join(ET_DIR, slug, fileName);
      if (existsSync(oldPath)) {
        const old = readJson(oldPath) as Partial<HistoricalContext> & { narrative_text?: string | null };
        const strip = (c: Partial<HistoricalContext> | undefined): string =>
          JSON.stringify(c ? { kg: c.kg, wikipedia: c.wikipedia, wikidata: c.wikidata, classification: c.classification, interval: c.interval } : null);
        if (old.narrative_text && old.verification_passed === true && strip(old) === strip(ctx)) {
          ctx.narrative_text = old.narrative_text;
          ctx.narrative_headline = old.narrative_headline ?? null;
          ctx.verification_passed = true;
          ctx.completion_status = old.completion_status;
          result.carriedOver += 1;
        }
      }
      if (ctx.narrative_text && ctx.verification_passed) result.needsAuthoring += 0;
      else result.needsAuthoring += 1;

      const outDir = join(ET_DIR, slug);
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, fileName), JSON.stringify(ctx, null, 1) + '\n');
      entityIndex.push({ context_id: contextId, interval: { from: seg.from, to: seg.to }, classification, file: fileName });
      result.contexts += 1;
    }

    writeFileSync(
      join(ET_DIR, slug, 'index.json'),
      JSON.stringify({ version: 2, generatedAt: new Date().toISOString(), entity_id: entityId, entity_name: entityName, contexts: entityIndex }, null, 1) + '\n',
    );
    rootEntities.push({ entity_id: entityId, slug, entity_name: entityName, contextCount: entityIndex.length, contexts: entityIndex });
    result.entities += 1;
  }

  writeFileSync(
    join(ET_DIR, 'index.json'),
    JSON.stringify({ version: 2, generatedAt: new Date().toISOString(), entityCount: rootEntities.length, contextCount: result.contexts, entities: rootEntities }, null, 1) + '\n',
  );

  return result;
}

const summary = main();
console.log(`entities: ${summary.entities}`);
console.log(`contexts: ${summary.contexts}`);
console.log(`carried over verified narratives: ${summary.carriedOver}`);
console.log(`contexts needing authoring: ${summary.needsAuthoring}`);
