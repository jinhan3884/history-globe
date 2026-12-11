/**
 * WO-N3 — unified historical evidence workspace (ResearchCase).
 *
 * Four source streams converge here before narrative authoring:
 *   A. temporal polygons (Observation)  — refs into data/change-cause
 *   B. K2 changes (Change)              — refs into K2 facts
 *   C. Wikidata statements              — fact-level, qualifiers + references
 *   D. Wikipedia History sections       — passage-level, section anchors
 *
 * Every stream records a SourceCoverage disposition per research case
 * (WO-N3 §8.3); NOT_ATTEMPTED cannot pass a stream gate.
 */

export const SOURCE_STREAMS = ['A_POLYGONS', 'B_K2', 'C_WIKIDATA', 'D_WIKIPEDIA'] as const;
export type SourceStream = (typeof SOURCE_STREAMS)[number];

export const COVERAGE_DISPOSITIONS = [
  'USED',
  'INSPECTED_NO_RELEVANT_FACTS',
  'UNAVAILABLE_AFTER_ATTEMPT',
  'AMBIGUOUS_MAPPING',
  'RETRIEVAL_FAILED',
  'NOT_ATTEMPTED',
] as const;
export type CoverageDisposition = (typeof COVERAGE_DISPOSITIONS)[number];

/** WO-N3 §8.3 — per-stream coverage ledger for one research case. */
export interface SourceCoverage {
  case_id: string;
  source_stream: SourceStream;
  attempted_at: string;
  retrieval_status: CoverageDisposition;
  resolved_source_ids: string[];
  content_fetched: boolean;
  relevant_items_found: number;
  items_used_in_research: string[];
  items_used_in_narrative: string[];
  reason_if_no_relevant_content: string | null;
  errors: string[];
}

/** WO-N3 §8.1 — a historical fact from any stream. */
export interface HistoricalFact {
  fact_id: string;
  subject_entity_id: string;
  fact_type: string;
  /** Predicate / property ID (Wikidata PID) or stream-specific type. */
  predicate: string;
  value: string;
  linked_entity_id: string | null;
  event_id: string | null;
  valid_from: number | null;
  valid_to: number | null;
  date_precision: string | null;
  geographic_scope: string | null;
  source_evidence_ids: string[];
  source_status: string;
  confidence: number;
}

/** WO-N3 §8.2 — evidence with section/revision-level provenance. */
export interface WorkspaceEvidence {
  evidence_id: string;
  source_type: 'WIKIDATA' | 'WIKIPEDIA' | 'OTHER';
  source_title: string;
  canonical_url: string | null;
  /** QID / PID / page revision / section anchor. */
  source_item_id: string | null;
  retrieved_at: string | null;
  relevant_excerpt_or_evidence_note: string;
  linked_fact_or_claim_id: string | null;
  evidence_role: string;
  verification_status: string;
}

/** WO-N3 §8 — one researched entity+interval case. */
export interface ResearchCase {
  case_id: string;
  entity_id: string;
  historical_entity_name: string;
  interval: { from: number | null; to: number | null };
  change_ids: string[];
  case_kind: 'HISTORICAL_TRANSITION' | 'DATASET_BOUNDARY';
  source_coverage: SourceCoverage[];
  observation_refs: string[];
  change_refs: string[];
  historical_facts: HistoricalFact[];
  reconciled_events: string[];
  cause_links: Array<{ cause_id: string; event_id: string; status: string }>;
  driver_claims: string[];
  research_log: string[];
  unresolved_issues: string[];
  narrative: ResearchNarrative | null;
  data_note: string;
  completion_status:
    | 'COMPLETE_SOURCE_GROUNDED'
    | 'COMPLETE_WITH_RESEARCHED_UNCERTAINTY'
    | 'INCOMPLETE_RESEARCH'
    | 'INCOMPLETE_SOURCE_RETRIEVAL'
    | 'REQUIRES_MANUAL_REVIEW'
    | null;
}

/** Authored N3 narrative with citation-level verification metadata. */
export interface ResearchNarrative {
  text: string;
  word_count: number;
  citations: string[];
  verification_passed: boolean;
  verification_problems: string[];
  model: string;
  classification: 'HISTORICAL_TRANSITION' | 'DATASET_BOUNDARY';
  data_note: string;
  verification_status: string;
}

/** Bounded evidence pack handed to the narrative author. */
export interface EvidencePack {
  case_id: string;
  entityName: string;
  interval: { from: number | null; to: number | null };
  classification: NarrativeClassificationPack;
  changeSummary: {
    changeType: string;
    areaBeforeKm2: number | null;
    areaAfterKm2: number | null;
    areaAddedKm2: number;
    areaLostKm2: number;
    netAreaChangeKm2: number;
    regionLabel: string | null;
  };
  historicalStatusLine: string | null;
  /** Wikipedia History passages relevant to the interval (section-anchored). */
  passages: Array<{
    passage_id: string;
    section_title: string;
    section_anchor: string;
    text: string;
    source_url: string;
  }>;
  /** Wikidata statements relevant to the interval. */
  statements: Array<{
    fact_id: string;
    predicate: string;
    value: string;
    qualifiers: string[];
    references: number;
    source_url: string | null;
  }>;
  priorCause: {
    cause_type: string;
    causal_status: string;
    research_status: string;
    notes_short: string | null;
  } | null;
}

type NarrativeClassificationPack = 'HISTORICAL_TRANSITION' | 'DATASET_BOUNDARY';
