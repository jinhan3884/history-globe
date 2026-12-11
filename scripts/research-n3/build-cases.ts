/**
 * WO-N3 orchestrator — assembles ResearchCase files (src/research/workspace.ts)
 * from the four source streams for the PoC sample:
 *
 *   A. temporal polygons  -> observation refs + geometry/K2 metrics from
 *                            data/change-cause/observations.json
 *   B. K2 changes         -> change row + area metrics from data/change-cause/changes.json
 *   C. Wikidata statements-> extractStatements() over cached wbgetentities docs
 *   D. Wikipedia History  -> fetchHistorySections() over knowledge-mapped titles
 *
 * Usage: node --import tsx scripts/research-n3/build-cases.ts [--limit N]
 * Writes data/research/cases/<case_id>.json (':' -> '_') and cases/index.json.
 * Idempotent: stream C/D raw retrievals are cache-backed; case files are rewritten.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SOURCE_STREAMS,
  type CoverageDisposition,
  type HistoricalFact,
  type ResearchCase,
  type SourceCoverage,
  type WorkspaceEvidence,
} from '../../src/research/workspace';
import { fetchHistorySections, type HistorySection } from './retrieve-wikipedia-history';
import { extractStatements, loadWikidataEntity, type WikidataStatementRow } from './wikidata-facts';

const CASES_DIR = 'data/research/cases';
const MAX_PASSAGES_PER_CASE = 40;
const MIN_PASSAGE_CHARS = 200;
/** Passage year tolerance around the case interval (WO-N3 §8.3). */
const PASSAGE_YEAR_HALF_WIDTH = 30;
/** Heading/section selection tolerance around the case interval. */
const SECTION_YEAR_HALF_WIDTH = 20;

// ---------------------------------------------------------------------------
// Trusted local dataset shapes (authored by earlier WO phases of this repo)
// ---------------------------------------------------------------------------

interface SampleEntry {
  change_id: string;
  entity_id: string;
  change_type: string;
  era: string;
  region: string;
  ref_year: number;
}

interface ObservationRow {
  observation_id: string;
  entity_id: string;
  valid_from: number;
  valid_to: number;
  geometry_ref: string;
  area_km2: number | null;
  centroid_lon: number | null;
  centroid_lat: number | null;
  source_status: string;
  confidence: number;
}

interface ChangeRow {
  change_id: string;
  entity_id: string;
  from_observation_id: string | null;
  to_observation_id: string | null;
  change_type: string;
  area_before_km2: number;
  area_after_km2: number;
  area_added_km2: number;
  area_lost_km2: number;
  net_area_change_km2: number;
  change_status: string;
  confidence: number;
}

interface EntityRow {
  entityId: string;
  name: string;
  type: string;
  wikidataId: string | null;
  firstYear: number | null;
  lastYear: number | null;
}

interface KnowledgeEntry {
  wikipedia?: { title?: string; url?: string };
}

interface PocSampleFile {
  sample: SampleEntry[];
}

// The case file is a ResearchCase plus its raw WorkspaceEvidence records
// (facts/passages reference them via source_evidence_ids).
type ResearchCaseFile = ResearchCase & {
  evidence: WorkspaceEvidence[];
  /** Full Stream D passages (EvidencePack.passages contract) kept for the narrative author. */
  passages: Array<{ passage_id: string; section_title: string; section_anchor: string; text: string; source_url: string }>;
};

function loadJson<T>(path: string): T {
  // Trusted repo-authored datasets; shapes are declared above and validated by usage.
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

// ---------------------------------------------------------------------------
// Year parsing helpers (BC-aware)
// ---------------------------------------------------------------------------

const YEAR_TOKEN = /(\d{3,4})\s*(BCE?|AD|CE)?/gi;
const CENTURY_TOKEN = /(\d{1,2})(?:st|nd|rd|th)\s+century(?:\s+(BCE|BC))?/gi;

function toSignedYear(n: number, era: string | undefined): number {
  return /^(BC|BCE)$/i.test(era ?? '') ? -n : n;
}

/** All year tokens in the text: plain/BC years plus "5th century BC" forms. */
function extractYears(text: string): number[] {
  const years: number[] = [];
  for (const m of text.matchAll(YEAR_TOKEN)) years.push(toSignedYear(Number.parseInt(m[1], 10), m[2]));
  for (const m of text.matchAll(CENTURY_TOKEN)) {
    const century = Number.parseInt(m[1], 10);
    const start = toSignedYear((century - 1) * 100, m[2]);
    years.push(start);
  }
  return years.filter((y) => Number.isFinite(y));
}

function rangesOverlap(aFrom: number, aTo: number, bFrom: number, bTo: number): boolean {
  return aFrom <= bTo && aTo >= bFrom;
}

function headingYearRange(heading: string): { from: number; to: number } | null {
  const years = extractYears(heading);
  if (years.length === 0) return null;
  return { from: Math.min(...years), to: Math.max(...years) };
}

// ---------------------------------------------------------------------------
// Stream D passage extraction
// ---------------------------------------------------------------------------

interface Passage {
  passage_id: string;
  section_index: string;
  section_title: string;
  section_anchor: string;
  text: string;
  years: number[];
}

function splitSentences(text: string): string[] {
  const pieces = text.replace(/\s*\n+\s*/g, ' ').split(/(?<=[.!?])\s+(?=["“(]?[A-Z0-9])/);
  const merged: string[] = [];
  for (const piece of pieces) {
    const prev = merged[merged.length - 1];
    // re-join common abbreviations and mid-sentence breaks
    if (prev && (/\b(c|ca|cf|e\.g|i\.e|approx|no|vol|p|pp|St|Mr|Dr|Jr|vs|etc|ser)\.\s*$/i.test(prev) || /^[a-z;,]/.test(piece))) {
      merged[merged.length - 1] = `${prev} ${piece}`;
    } else {
      merged.push(piece);
    }
  }
  return merged;
}

function extractPassages(
  section: HistorySection,
  interval: { from: number; to: number },
  prefix: string,
): Passage[] {
  if (section.text === null) return [];
  const sentences = splitSentences(section.text);
  const out: Passage[] = [];
  // sliding 2-sentence groups (step 2); short groups extend to 3-4 sentences
  for (let start = 0; start + 2 <= sentences.length; start += 2) {
    let end = start + 2;
    const years = extractYears(sentences.slice(start, end).join(' '));
    const relevant = years.some((y) => rangesOverlap(y, y, interval.from - PASSAGE_YEAR_HALF_WIDTH, interval.to + PASSAGE_YEAR_HALF_WIDTH));
    if (!relevant) continue;
    let text = sentences.slice(start, end).join(' ');
    while (text.length < MIN_PASSAGE_CHARS && end < sentences.length) {
      end += 1;
      text = sentences.slice(start, end).join(' ');
    }
    if (text.length < MIN_PASSAGE_CHARS) break;
    out.push({
      passage_id: `${prefix}:${section.index}:${start}`,
      section_index: section.index,
      section_title: section.line,
      section_anchor: section.anchor,
      text,
      years,
    });
    if (out.length >= MAX_PASSAGES_PER_CASE) break;
  }
  return out;
}

/** Interval-relevant section = heading year-range overlaps [from-20, to+20] OR heading keyword match. */
function isRelevantSection(section: HistorySection, interval: { from: number; to: number }): boolean {
  const range = headingYearRange(section.line);
  if (range && rangesOverlap(range.from, range.to, interval.from - SECTION_YEAR_HALF_WIDTH, interval.to + SECTION_YEAR_HALF_WIDTH)) {
    return true;
  }
  // year-free headings: keep the classic history-bearing keywords
  return /(histor|background|origin|formation|found|establish|independen|unificat|conquest|annexat|declin|\bfall|dissolut|collapse|rise|ancient|medieval)/i.test(
    section.line,
  );
}

// ---------------------------------------------------------------------------
// Stream D mapping checks
// ---------------------------------------------------------------------------

/** Modern sovereign-state pages that ancient polities are frequently mis-mapped onto. */
const MODERN_COUNTRY_TITLES: Record<string, true> = {
  Belgium: true, Netherlands: true, Luxembourg: true, France: true, Spain: true, Portugal: true,
  Italy: true, Germany: true, Greece: true, Turkey: true, Egypt: true, Iraq: true, Iran: true,
  Syria: true, Lebanon: true, Israel: true, Jordan: true, 'Saudi Arabia': true, Yemen: true,
  Tunisia: true, Libya: true, Algeria: true, Morocco: true, India: true, Pakistan: true,
  China: true, Japan: true, Korea: true, Mexico: true, Peru: true, 'United States': true,
};

function detectMappingIssues(entity: EntityRow, title: string, era: string): string[] {
  const issues: string[] = [];
  if (/language/i.test(title) && entity.type === 'polity') {
    issues.push(`AMBIGUOUS_MAPPING: polity entity mapped to a language page ("${title}")`);
  }
  if (era === 'ancient' && MODERN_COUNTRY_TITLES[title] === true) {
    issues.push(`AMBIGUOUS_MAPPING: ancient polity mapped to a modern country page ("${title}")`);
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Coverage ledger helper
// ---------------------------------------------------------------------------

function makeCoverage(
  caseId: string,
  stream: (typeof SOURCE_STREAMS)[number],
  retrievalStatus: CoverageDisposition,
  opts: {
    resolvedSourceIds: string[];
    contentFetched: boolean;
    relevantItemsFound: number;
    itemsUsed: string[];
    reason: string | null;
    errors?: string[];
  },
): SourceCoverage {
  return {
    case_id: caseId,
    source_stream: stream,
    attempted_at: new Date().toISOString(),
    retrieval_status: retrievalStatus,
    resolved_source_ids: opts.resolvedSourceIds,
    content_fetched: opts.contentFetched,
    relevant_items_found: opts.relevantItemsFound,
    items_used_in_research: opts.itemsUsed,
    items_used_in_narrative: [],
    reason_if_no_relevant_content: opts.reason,
    errors: opts.errors ?? [],
  };
}

// ---------------------------------------------------------------------------
// Case assembly
// ---------------------------------------------------------------------------

interface CaseInputs {
  sample: SampleEntry;
  change: ChangeRow | undefined;
  observations: Map<string, ObservationRow>;
  entity: EntityRow | undefined;
  knowledge: KnowledgeEntry | undefined;
}

interface StreamCResult {
  coverage: SourceCoverage;
  facts: WikidataStatementRow[];
}

async function buildStreamC(caseId: string, inputs: CaseInputs, interval: { from: number; to: number }): Promise<StreamCResult> {
  const entity = inputs.entity;
  if (!entity) {
    return { coverage: makeCoverage(caseId, 'C_WIKIDATA', 'UNAVAILABLE_AFTER_ATTEMPT', {
      resolvedSourceIds: [], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
      reason: 'entity not present in data/entities.json registry',
    }), facts: [] };
  }
  if (!entity.wikidataId) {
    return { coverage: makeCoverage(caseId, 'C_WIKIDATA', 'UNAVAILABLE_AFTER_ATTEMPT', {
      resolvedSourceIds: [], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
      reason: 'entity has no matched Wikidata QID (matchStatus unmatched in entities.json)',
    }), facts: [] };
  }
  const qid = entity.wikidataId;
  try {
    const entityDoc = await loadWikidataEntity(qid);
    const extraction = extractStatements(entityDoc, {
      subjectEntityId: inputs.sample.entity_id,
      qid,
      from: interval.from,
      to: interval.to,
    });
    const facts = extraction.rows;
    if (facts.length === 0) {
      const s = extraction.stats;
      return { coverage: makeCoverage(caseId, 'C_WIKIDATA', 'INSPECTED_NO_RELEVANT_FACTS', {
        resolvedSourceIds: [qid], contentFetched: true, relevantItemsFound: 0, itemsUsed: [],
        reason: `inspected ${s.inspected} statements on ${qid}; ${s.excludedOutOfInterval} dated out of interval, ${s.excludedExternalId} external-id; none in scope`,
      }), facts };
    }
    return { coverage: makeCoverage(caseId, 'C_WIKIDATA', 'USED', {
      resolvedSourceIds: [qid], contentFetched: true, relevantItemsFound: facts.length, itemsUsed: facts.map((f) => f.fact_id),
      reason: null,
    }), facts };
  } catch (err) {
    return { coverage: makeCoverage(caseId, 'C_WIKIDATA', 'RETRIEVAL_FAILED', {
      resolvedSourceIds: [qid], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
      reason: 'Wikidata entity retrieval failed after one retry',
      errors: [err instanceof Error ? err.message : String(err)],
    }), facts: [] };
  }
}

interface StreamDResult {
  coverage: SourceCoverage;
  passages: Passage[];
  fetchedTitle: string | null;
  mappingIssues: string[];
  /** Sections with text that passed interval/keyword relevance. */
  relevantSectionCount: number;
}

async function buildStreamD(caseId: string, inputs: CaseInputs, interval: { from: number; to: number }): Promise<StreamDResult> {
  const { entity, knowledge, sample } = inputs;
  if (!entity) {
    return { coverage: makeCoverage(caseId, 'D_WIKIPEDIA', 'UNAVAILABLE_AFTER_ATTEMPT', {
      resolvedSourceIds: [], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
      reason: 'entity not present in data/entities.json registry',
    }), passages: [], fetchedTitle: null, mappingIssues: [], relevantSectionCount: 0 };
  }
  const wp = knowledge?.wikipedia;
  if (!wp || !wp.title) {
    return { coverage: makeCoverage(caseId, 'D_WIKIPEDIA', 'UNAVAILABLE_AFTER_ATTEMPT', {
      resolvedSourceIds: [], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
      reason: 'entities-knowledge.json has no Wikipedia title mapped for this entity',
    }), passages: [], fetchedTitle: null, mappingIssues: [], relevantSectionCount: 0 };
  }
  const title = wp.title;
  const mappingIssues = detectMappingIssues(entity, title, sample.era);
  try {
    const sections = await fetchHistorySections(title);
    const relevant = sections.filter((s) => s.text !== null && isRelevantSection(s, interval));
    const passages = relevant.flatMap((s) => extractPassages(s, interval, `wp:${title}`)).slice(0, MAX_PASSAGES_PER_CASE);
    if (passages.length === 0) {
      const status: CoverageDisposition = mappingIssues.length > 0 ? 'AMBIGUOUS_MAPPING' : 'INSPECTED_NO_RELEVANT_FACTS';
      return { coverage: makeCoverage(caseId, 'D_WIKIPEDIA', status, {
        resolvedSourceIds: [title], contentFetched: true, relevantItemsFound: 0, itemsUsed: [],
        reason: mappingIssues.length > 0
          ? `${mappingIssues.join('; ')}; no interval-relevant passages found on the mapped page`
          : `page fetched (${sections.length} sections, ${relevant.length} relevant) but no passage years within [${interval.from - PASSAGE_YEAR_HALF_WIDTH}, ${interval.to + PASSAGE_YEAR_HALF_WIDTH}]`,
        errors: mappingIssues,
    }), passages: [], fetchedTitle: title, mappingIssues, relevantSectionCount: relevant.length };
    }
    return { coverage: makeCoverage(caseId, 'D_WIKIPEDIA', 'USED', {
      resolvedSourceIds: [title], contentFetched: true, relevantItemsFound: passages.length,
      itemsUsed: passages.map((p) => p.passage_id), reason: null,
    }), passages, fetchedTitle: title, mappingIssues, relevantSectionCount: relevant.length };
  } catch (err) {
    return { coverage: makeCoverage(caseId, 'D_WIKIPEDIA', 'RETRIEVAL_FAILED', {
      resolvedSourceIds: [title], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
      reason: 'Wikipedia section retrieval failed after one retry', errors: [err instanceof Error ? err.message : String(err)],
    }), passages: [], fetchedTitle: title, mappingIssues, relevantSectionCount: 0 };
  }
}

function buildEvidence(facts: WikidataStatementRow[], passages: Passage[], title: string | null, qid: string | null): WorkspaceEvidence[] {
  const evidence: WorkspaceEvidence[] = [];
  const retrievedAt = new Date().toISOString();
  for (const fact of facts) {
    evidence.push({
      evidence_id: `ev:${fact.fact_id}`,
      source_type: 'WIKIDATA',
      source_title: qid ? `Wikidata ${qid}` : 'Wikidata',
      canonical_url: qid ? `https://www.wikidata.org/wiki/${qid}` : null,
      source_item_id: fact.source_evidence_ids[0] ?? null,
      retrieved_at: retrievedAt,
      relevant_excerpt_or_evidence_note: `${fact.predicate} = ${fact.value}${fact.qualifiers.length > 0 ? ` (qualifiers: ${fact.qualifiers.join('; ')})` : ''}; ${fact.references} reference(s)`,
      linked_fact_or_claim_id: fact.fact_id,
      evidence_role: 'fact_support',
      verification_status: fact.references > 0 ? 'SOURCED' : 'UNSOURCED',
    });
  }
  for (const passage of passages) {
    evidence.push({
      evidence_id: `ev:${passage.passage_id}`,
      source_type: 'WIKIPEDIA',
      source_title: title ?? passage.section_title,
      canonical_url: title ? `https://en.wikipedia.org/wiki/${title.replace(/ /g, '_')}#${passage.section_anchor}` : null,
      source_item_id: `section=${passage.section_index};anchor=${passage.section_anchor}`,
      retrieved_at: retrievedAt,
      relevant_excerpt_or_evidence_note: passage.text.slice(0, 300),
      linked_fact_or_claim_id: passage.passage_id,
      evidence_role: 'narrative_context',
      verification_status: 'RETRIEVED_LIVE',
    });
  }
  return evidence;
}

async function buildCase(inputs: CaseInputs): Promise<ResearchCaseFile> {
  const { sample, change, observations } = inputs;
  const caseId = sample.change_id;
  const fromObs = change?.from_observation_id ? observations.get(change.from_observation_id) : undefined;
  const toObs = change?.to_observation_id ? observations.get(change.to_observation_id) : undefined;
  const interval = {
    from: fromObs?.valid_from ?? sample.ref_year,
    to: toObs?.valid_to ?? sample.ref_year,
  };

  const obsRefs = [change?.from_observation_id, change?.to_observation_id].filter((id): id is string => id !== null);
  const obsFound = obsRefs.filter((id) => observations.has(id));

  const streamA = makeCoverage(caseId, 'A_POLYGONS', obsFound.length > 0 ? 'USED' : 'UNAVAILABLE_AFTER_ATTEMPT', {
    resolvedSourceIds: obsFound, contentFetched: obsFound.length > 0,
    relevantItemsFound: obsFound.length, itemsUsed: obsFound,
    reason: obsFound.length > 0 ? null : 'no observation rows resolved for this change',
  });

  const streamB = change
    ? makeCoverage(caseId, 'B_K2', 'USED', {
        resolvedSourceIds: [change.change_id], contentFetched: true, relevantItemsFound: 1,
        itemsUsed: [change.change_id], reason: null,
      })
    : makeCoverage(caseId, 'B_K2', 'UNAVAILABLE_AFTER_ATTEMPT', {
        resolvedSourceIds: [], contentFetched: false, relevantItemsFound: 0, itemsUsed: [],
        reason: 'change_id not found in data/change-cause/changes.json',
      });

  const streamC = await buildStreamC(caseId, inputs, interval);
  const streamD = await buildStreamD(caseId, inputs, interval);

  const qid = inputs.entity?.wikidataId ?? null;
  const evidence = buildEvidence(streamC.facts, streamD.passages, streamD.fetchedTitle, qid);
  const facts: HistoricalFact[] = streamC.facts;

  const log: string[] = [
    `interval derived from change observations: [${interval.from}, ${interval.to}] (ref_year ${sample.ref_year}, change_type ${sample.change_type})`,
  ];
  if (change) {
    log.push(
      `K2 metrics: area ${change.area_before_km2.toFixed(0)} -> ${change.area_after_km2.toFixed(0)} km2 (net ${change.net_area_change_km2.toFixed(0)}, +${change.area_added_km2.toFixed(0)}/-${change.area_lost_km2.toFixed(0)}), status ${change.change_status}, confidence ${change.confidence}`,
    );
  }
  log.push(`stream C: ${streamC.facts.length} relevant Wikidata statements (transition PIDs always relevant; windowed PIDs within ±${SECTION_YEAR_HALF_WIDTH}y)`);
  log.push(`stream D: ${streamD.passages.length} passages from "${streamD.fetchedTitle ?? '<unmapped>'}" (${streamD.relevantSectionCount} of the page's candidate sections interval-relevant; heading year overlap ±${SECTION_YEAR_HALF_WIDTH}y or keyword; passage years ±${PASSAGE_YEAR_HALF_WIDTH}y)`);

  const unresolved: string[] = [...streamD.mappingIssues];
  if (!change) unresolved.push('change row missing from changes.json');
  if (change && change.change_status === 'AMBIGUOUS') unresolved.push('K2 change_status AMBIGUOUS — polygon metrics uncertain');
  if (obsFound.length < obsRefs.length) unresolved.push(`${obsRefs.length - obsFound.length} observation ref(s) unresolved in observations.json`);

  return {
    case_id: caseId,
    entity_id: sample.entity_id,
    historical_entity_name: inputs.entity?.name ?? sample.entity_id,
    interval,
    change_ids: [caseId],
    case_kind: 'HISTORICAL_TRANSITION',
    source_coverage: [streamA, streamB, streamC.coverage, streamD.coverage],
    observation_refs: obsRefs,
    change_refs: [caseId],
    historical_facts: facts,
    reconciled_events: [],
    cause_links: [],
    driver_claims: [],
    research_log: log,
    unresolved_issues: unresolved,
    narrative: null,
    data_note:
      'WO-N3 Phase 1 retrieval record: interval = change observation years (appearance/disappearance collapses to ref_year). ' +
      'Stream C relevance: transition PIDs (P571/P576/P1365/P1366/P155/P156) always relevant for transition changes; windowed PIDs (P36) require overlap with [from-20, to+20]. ' +
      'Stream D relevance: heading year-range overlap with [from-20, to+20] or history keyword; passages = 2+ sentence groups with a year token in [from-30, to+30], >=200 chars. ' +
      'Narrative authoring and event reconciliation are later WO phases; completion_status intentionally null.',
    completion_status: null,
    passages: streamD.passages.map((p) => ({
      passage_id: p.passage_id,
      section_title: p.section_title,
      section_anchor: p.section_anchor,
      text: p.text,
      source_url: `https://en.wikipedia.org/wiki/${(streamD.fetchedTitle ?? '').replace(/ /g, '_')}#${p.section_anchor}`,
    })),
    evidence,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const limitArg = process.argv.indexOf('--limit');
  const limit = limitArg > -1 ? Number.parseInt(process.argv[limitArg + 1] ?? '200', 10) : 200;

  const sampleFile = loadJson<PocSampleFile>('data/change-cause/poc-sample.json');
  const changesFile = loadJson<{ table: ChangeRow[] }>('data/change-cause/changes.json');
  const observationsFile = loadJson<{ table: ObservationRow[] }>('data/change-cause/observations.json');
  const knowledgeFile = loadJson<{ knowledge: Record<string, KnowledgeEntry> }>('data/knowledge/entities-knowledge.json');

  const changesById = new Map(changesFile.table.map((c) => [c.change_id, c]));
  // entities.json was authored as a registry array (N1); tolerate both wrapped and bare forms.
  const entitiesRaw: unknown = loadJson<unknown>('data/entities.json');
  const entityList: EntityRow[] = Array.isArray(entitiesRaw)
    ? entitiesRaw
    : (entitiesRaw as { entities: EntityRow[] }).entities;
  const observationsById = new Map(observationsFile.table.map((o) => [o.observation_id, o]));
  const entitiesById = new Map(entityList.map((e) => [e.entityId, e]));

  const slice = sampleFile.sample.slice(0, limit);
  mkdirSync(CASES_DIR, { recursive: true });

  const indexEntries: Array<Record<string, unknown>> = [];
  const tally: Record<CoverageDisposition, number> = {
    USED: 0, INSPECTED_NO_RELEVANT_FACTS: 0, UNAVAILABLE_AFTER_ATTEMPT: 0,
    AMBIGUOUS_MAPPING: 0, RETRIEVAL_FAILED: 0, NOT_ATTEMPTED: 0,
  };

  for (const entry of slice) {
    const inputs: CaseInputs = {
      sample: entry,
      change: changesById.get(entry.change_id),
      observations: observationsById,
      entity: entitiesById.get(entry.entity_id),
      knowledge: knowledgeFile.knowledge[entry.entity_id],
    };
    if (!inputs.change) {
      console.error(`[skip] ${entry.change_id}: no change row`);
      continue;
    }
    const testCase = await buildCase(inputs);
    const fileName = `${entry.change_id.replace(/:/g, '_')}.json`;
    writeFileSync(join(CASES_DIR, fileName), JSON.stringify(testCase, null, 1));

    const coverageByStream = Object.fromEntries(
      testCase.source_coverage.map((c) => [c.source_stream, c.retrieval_status]),
    );
    for (const c of testCase.source_coverage) tally[c.retrieval_status] += 1;
    indexEntries.push({
      case_id: testCase.case_id,
      file: fileName,
      entity_id: testCase.entity_id,
      entity_name: testCase.historical_entity_name,
      change_type: entry.change_type,
      era: entry.era,
      interval: testCase.interval,
      coverage: coverageByStream,
      wikidata_facts: testCase.historical_facts.length,
      wikipedia_passages: testCase.evidence.filter((e) => e.source_type === 'WIKIPEDIA').length,
      unresolved_issues: testCase.unresolved_issues,
    });
    console.log(`[ok] ${testCase.case_id} | A:${coverageByStream.A_POLYGONS} B:${coverageByStream.B_K2} C:${coverageByStream.C_WIKIDATA} D:${coverageByStream.D_WIKIPEDIA} | facts ${testCase.historical_facts.length} | passages ${indexEntries[indexEntries.length - 1].wikipedia_passages}`);
  }

  const index = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: 'scripts/research-n3/build-cases.ts',
    sample: 'data/change-cause/poc-sample.json',
    cases_built: indexEntries.length,
    coverage_tally: tally,
    cases: indexEntries,
  };
  writeFileSync(join(CASES_DIR, 'index.json'), JSON.stringify(index, null, 1));
  console.log(`[done] ${indexEntries.length} cases -> ${CASES_DIR}/; coverage tally ${JSON.stringify(tally)}`);
}

await main();
