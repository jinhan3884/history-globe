/**
 * WO-C1 — Change–Cause relational schema v0.1.
 *
 * Three-stage historical model: Observation → Change → Cause. No Driver
 * layer, no Theory layer, no causal inference from temporal overlap.
 * UNKNOWN is a valid completed research state; never invent a cause.
 *
 * These types are shared by build scripts (Node/tsx) and browser code, so
 * the module must stay dependency-free and side-effect free.
 *
 * Implementation note: the "relational" tables are deterministic JSON
 * artifacts under `data/change-cause/` (see docs/DECISION_LOG). Each table
 * has a single primary key and explicit foreign keys; cross-references are
 * validated by tests.
 */

// ---------------------------------------------------------------------------
// Controlled vocabularies
// ---------------------------------------------------------------------------

export const CHANGE_TYPES = [
  'APPEARANCE',
  'EXPANSION',
  'CONTRACTION',
  'MIXED_CHANGE',
  'FRAGMENTATION',
  'MERGER',
  'DISSOLUTION',
  'OBSERVATION_END',
  'STABLE',
  'OTHER',
] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

export const EVENT_TYPES = [
  'WAR',
  'BATTLE',
  'CONQUEST',
  'TREATY',
  'ANNEXATION',
  'SUCCESSION',
  'DYNASTIC_UNION',
  'SECESSION',
  'INDEPENDENCE',
  'CIVIL_WAR',
  'REVOLUTION',
  'COLONIZATION',
  'DECOLONIZATION',
  'FEDERATION',
  'UNIFICATION',
  'PARTITION',
  'DISSOLUTION',
  'OTHER',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const CAUSE_TYPES = [
  'WAR_CONQUEST',
  'TREATY_CESSION',
  'ANNEXATION',
  'SUCCESSION',
  'DYNASTIC_UNION',
  'SECESSION',
  'INDEPENDENCE',
  'CIVIL_WAR',
  'REVOLUTION',
  'COLONIZATION',
  'DECOLONIZATION',
  'FEDERATION',
  'UNIFICATION',
  'PARTITION',
  'DISSOLUTION',
  'OTHER',
  'UNKNOWN_AFTER_RESEARCH',
  'UNKNOWN',
] as const;
export type CauseType = (typeof CAUSE_TYPES)[number];

export const MECHANISMS = [
  'TERRITORIAL_ACQUISITION',
  'TERRITORIAL_CESSION',
  'MILITARY_OCCUPATION',
  'POLITICAL_INCORPORATION',
  'STATE_SPLIT',
  'STATE_MERGER',
  'INHERITANCE',
  'INDEPENDENCE',
  'STATE_DISSOLUTION',
  'BOUNDARY_SETTLEMENT',
  'OTHER',
  'UNKNOWN',
] as const;
export type Mechanism = (typeof MECHANISMS)[number];

export const CAUSAL_STATUSES = [
  'CONFIRMED',
  'PROBABLE',
  'DISPUTED',
  'UNKNOWN',
  'NOT_APPLICABLE_DATASET_BOUNDARY',
] as const;
export type CausalStatus = (typeof CAUSAL_STATUSES)[number];

export const RESEARCH_STATUSES = [
  'NOT_RESEARCHED',
  'SEARCHED_SOURCE_FOUND',
  'SEARCHED_MULTIPLE_SOURCES',
  'SEARCHED_NO_RELIABLE_CAUSE_FOUND',
  'REQUIRES_MANUAL_REVIEW',
] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];

export const SOURCE_TYPES = [
  'WIKIDATA',
  'WIKIPEDIA',
  'ENCYCLOPEDIA',
  'ACADEMIC_PAPER',
  'BOOK',
  'ARCHIVE',
  'OFFICIAL_SOURCE',
  'OTHER',
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const EVIDENCE_ROLES = [
  'SUPPORTS_OBSERVATION',
  'SUPPORTS_CHANGE',
  'SUPPORTS_EVENT',
  'SUPPORTS_CAUSE',
  'SUPPORTS_DRIVER',
  'CONTRADICTS_CAUSE',
  'CONTRADICTS_DRIVER',
  'BACKGROUND_ONLY',
] as const;
export type EvidenceRole = (typeof EVIDENCE_ROLES)[number];

/** WO-N1 §4 — why the Cause/Event happened (one level deeper than Cause). */
export const DRIVER_TYPES = [
  'STRATEGIC_SECURITY',
  'POLITICAL',
  'DYNASTIC',
  'ECONOMIC',
  'RELIGIOUS',
  'ETHNIC_NATIONAL',
  'COLONIAL',
  'INTERNAL_INSTABILITY',
  'EXTERNAL_PRESSURE',
  'RESOURCE',
  'OTHER',
  'UNKNOWN',
] as const;
export type DriverType = (typeof DRIVER_TYPES)[number];
export const DRIVER_STATUSES = [
  'SUPPORTED',
  'PROBABLE',
  'DISPUTED',
  'UNKNOWN',
] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

/** WO-N1 §10 — Driver record, always linked to a Cause, never to a polygon. */
export interface DriverRecord {
  driver_id: string;
  change_cause_id: string;
  driver_type: DriverType;
  driver_summary: string | null;
  driver_status: DriverStatus;
  confidence: number;
  source_evidence_ids: string[];
}

export const VERIFICATION_STATUSES = [
  'VERIFIED',
  'PROBABLE',
  'DISPUTED',
  'UNVERIFIED',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** Narrative verification is limited to two states (WO §5.3). */
export const NARRATIVE_VERIFICATION_STATUSES = [
  'VERIFIED',
  'REQUIRES_REVIEW',
] as const;
export type NarrativeVerificationStatus =
  (typeof NARRATIVE_VERIFICATION_STATUSES)[number];

/** Atlas observation-level source status (reused from the K/validation layer). */
export const SOURCE_STATUSES = [
  'CONFIRMED',
  'PROBABLE',
  'AMBIGUOUS',
  'UNMATCHED',
] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/** `entities` — authoritative entity key is the existing `ha:polity:*` id. */
export interface EntityRecord {
  entity_id: string;
  name: string;
  entity_type: string;
  wikidata_id: string | null;
  wikipedia_title: string | null;
  match_status: string;
  first_observed_year: number | null;
  last_observed_year: number | null;
}

/**
 * `observations` — one observed spatial state of an entity at a time slice.
 * `valid_from`/`valid_to` describe the atlas display interval (half-open:
 * the geometry of a slice is shown until the entity's next slice year);
 * the terminal observation has `valid_to = valid_from`.
 */
export interface ObservationRecord {
  observation_id: string;
  entity_id: string;
  valid_from: number;
  valid_to: number;
  geometry_ref: string;
  area_km2: number | null;
  centroid_lon: number | null;
  centroid_lat: number | null;
  source_status: SourceStatus;
  confidence: number;
  derivation_allowed: boolean;
}

/**
 * `changes` — measured transition between two observations. Reuses K2
 * Temporal Change facts verbatim where available (change_id = K2 fact id).
 * APPEARANCE is a dataset boundary, never a foundation claim;
 * OBSERVATION_END is a dataset boundary, never a dissolution claim.
 */
export interface ChangeRecord {
  change_id: string;
  entity_id: string;
  from_observation_id: string | null;
  to_observation_id: string | null;
  change_type: ChangeType;
  area_before_km2: number | null;
  area_after_km2: number | null;
  area_added_km2: number;
  area_lost_km2: number;
  net_area_change_km2: number;
  relative_area_change: number;
  centroid_shift_km: number | null;
  overlap_ratio: number | null;
  affected_region_label: string | null;
  change_status: SourceStatus;
  confidence: number;
}

/**
 * `events` — a historical occurrence that may explain one or more changes.
 * Only source-backed events from the K3 layer (plus enrichment) enter here.
 */
export interface EventRecord {
  event_id: string;
  event_name: string;
  event_type: string;
  start_date: number | null;
  end_date: number | null;
  date_precision: string;
  description_short: string | null;
  wikidata_id: string | null;
  wikipedia_title: string | null;
  source_status: string;
  confidence: number;
}

/**
 * `change_causes` — a direct, source-supported (or explicitly UNKNOWN)
 * explanation for one change. `causal_status = CONFIRMED` requires at least
 * one SUPPORTS_CAUSE evidence record (enforced by tests).
 */
export interface ChangeCauseRecord {
  change_cause_id: string;
  change_id: string;
  event_id: string | null;
  cause_type: CauseType;
  mechanism: Mechanism;
  causal_status: CausalStatus;
  confidence: number;
  research_status: ResearchStatus;
  notes_short: string | null;
}

/**
 * `source_evidence` — provenance for any supported record. Facts short,
 * evidence detailed: `evidence_text` carries the quoted/derived source
 * support; structured tables stay compact.
 */
export interface SourceEvidenceRecord {
  evidence_id: string;
  linked_record_type:
    | 'observation'
    | 'change'
    | 'cause'
    | 'event'
    | 'narrative'
    | 'driver';
  linked_record_id: string;
  source_type: SourceType;
  source_title: string;
  source_url: string | null;
  source_id: string | null;
  evidence_role: EvidenceRole;
  evidence_text: string;
  retrieved_at: string | null;
  verification_status: VerificationStatus;
  confidence: number;
}

export const NARRATIVE_MODES = [
  'CAUSE_SUPPORTED',
  'CHANGE_ONLY',
  'DISPUTED_CAUSE',
] as const;
export type NarrativeMode = (typeof NARRATIVE_MODES)[number];

export const NARRATIVE_CLASSIFICATIONS = [
  'HISTORICAL_TRANSITION',
  'DATASET_BOUNDARY',
] as const;
export type NarrativeClassification =
  (typeof NARRATIVE_CLASSIFICATIONS)[number];

/** `narratives` — generated only from the linked structured records above. */
export interface NarrativeRecord {
  narrative_id: string;
  change_id: string;
  narrative_mode: NarrativeMode;
  classification: NarrativeClassification;
  headline: string;
  summary_text: string;
  data_note: string;
  generated_from_record_ids: string[];
  source_evidence_ids: string[];
  cause_status: CausalStatus | null;
  research_status: ResearchStatus | null;
  driver_status: DriverStatus | null;
  verification_status: NarrativeVerificationStatus;
  word_count: number;
}

export const DRIVER_TYPE_LABEL: Record<DriverType, string> = {
  STRATEGIC_SECURITY: 'Strategic / security',
  POLITICAL: 'Political',
  DYNASTIC: 'Dynastic',
  ECONOMIC: 'Economic',
  RELIGIOUS: 'Religious',
  ETHNIC_NATIONAL: 'Ethnic / national',
  COLONIAL: 'Colonial',
  INTERNAL_INSTABILITY: 'Internal instability',
  EXTERNAL_PRESSURE: 'External pressure',
  RESOURCE: 'Resource',
  OTHER: 'Other',
  UNKNOWN: 'Unknown',
};

export const DRIVER_STATUS_LABEL: Record<DriverStatus, string> = {
  SUPPORTED: 'Source-supported',
  PROBABLE: 'Probable',
  DISPUTED: 'Disputed',
  UNKNOWN: 'Unknown',
};

export const CAUSE_TYPE_LABEL: Record<CauseType, string> = {
  WAR_CONQUEST: 'War / conquest',
  TREATY_CESSION: 'Treaty cession',
  ANNEXATION: 'Annexation',
  SUCCESSION: 'Succession',
  DYNASTIC_UNION: 'Dynastic union',
  SECESSION: 'Secession',
  INDEPENDENCE: 'Independence',
  CIVIL_WAR: 'Civil war',
  REVOLUTION: 'Revolution',
  COLONIZATION: 'Colonization',
  DECOLONIZATION: 'Decolonization',
  FEDERATION: 'Federation',
  UNIFICATION: 'Unification',
  PARTITION: 'Partition',
  DISSOLUTION: 'Dissolution',
  OTHER: 'Other',
  UNKNOWN_AFTER_RESEARCH: 'Unknown after research',
  UNKNOWN: 'Unknown',
};

export const MECHANISM_LABEL: Record<Mechanism, string> = {
  TERRITORIAL_ACQUISITION: 'Territorial acquisition',
  TERRITORIAL_CESSION: 'Territorial cession',
  MILITARY_OCCUPATION: 'Military occupation',
  POLITICAL_INCORPORATION: 'Political incorporation',
  STATE_SPLIT: 'State split',
  STATE_MERGER: 'State merger',
  INHERITANCE: 'Inheritance',
  INDEPENDENCE: 'Independence',
  STATE_DISSOLUTION: 'State dissolution',
  BOUNDARY_SETTLEMENT: 'Boundary settlement',
  OTHER: 'Other',
  UNKNOWN: 'Unknown',
};

export const CAUSAL_STATUS_LABEL: Record<CausalStatus, string> = {
  CONFIRMED: 'Confirmed',
  PROBABLE: 'Probable',
  DISPUTED: 'Disputed',
  UNKNOWN: 'Unknown',
  NOT_APPLICABLE_DATASET_BOUNDARY: 'Not applicable (dataset boundary)',
};

export const RESEARCH_STATUS_LABEL: Record<ResearchStatus, string> = {
  NOT_RESEARCHED: 'Not researched',
  SEARCHED_SOURCE_FOUND: 'Searched — source found',
  SEARCHED_MULTIPLE_SOURCES: 'Searched — multiple sources',
  SEARCHED_NO_RELIABLE_CAUSE_FOUND: 'Searched — no reliable cause found',
  REQUIRES_MANUAL_REVIEW: 'Requires manual review',
};

// ---------------------------------------------------------------------------
// Relational DB artifact container
// ---------------------------------------------------------------------------

export interface DbTable<T> {
  version: number;
  generatedAt: string;
  table: T[];
}

/** manifest.json — counts + provenance for the whole change-cause DB. */
export interface ChangeCauseDbManifest {
  version: number;
  generatedAt: string;
  sourceHashes: Record<string, string>;
  counts: Record<string, number>;
  notes: string[];
}

// ---------------------------------------------------------------------------
// Runtime bundle (browser payload for the left panel)
// ---------------------------------------------------------------------------

/** One change's full Narrative/Data/Sources payload for the UI. */
export interface UiChangeRecord {
  changeId: string;
  entityId: string;
  entityName: string;
  fromTime: number | null;
  toTime: number | null;
  changeType: ChangeType;
  changeTypeLabel: string;
  areaBeforeKm2: number | null;
  areaAfterKm2: number | null;
  areaAddedKm2: number;
  areaLostKm2: number;
  netAreaChangeKm2: number;
  netAreaChangePct: number;
  centroidShiftKm: number | null;
  overlapRatio: number | null;
  changeStatus: string;
  confidence: number;
  warnings: string[];
  /** PoC-enriched changes carry the full record; others resolve via entity chunks. */
  narrative: {
    narrativeId: string;
    narrativeMode: NarrativeMode;
    classification: NarrativeClassification;
    headline: string;
    summaryText: string;
    dataNote: string;
    wordCount: number;
    verificationStatus: NarrativeVerificationStatus;
    causeStatus: CausalStatus | null;
    researchStatus: ResearchStatus | null;
  } | null;
  cause: {
    causeType: CauseType;
    mechanism: Mechanism;
    causalStatus: CausalStatus;
    confidence: number;
    researchStatus: ResearchStatus;
    eventId: string | null;
    eventName: string | null;
    notesShort: string | null;
  } | null;
  driver: {
    driverId: string;
    driverType: DriverType;
    driverSummary: string | null;
    driverStatus: DriverStatus;
    confidence: number;
  } | null;
  sources: Array<{
    evidenceId: string;
    sourceType: SourceType;
    sourceTitle: string;
    sourceUrl: string | null;
    sourceId: string | null;
    evidenceRole: EvidenceRole;
    verificationStatus: VerificationStatus;
  }>;
}

export interface UiBundle {
  version: number;
  generatedAt: string;
  changesById: Record<string, UiChangeRecord>;
  /** entityId → enriched (PoC) change ids, ordered by fromTime. */
  entityChangeIds: Record<string, string[]>;
}

/**
 * Per-entity narrative chunk (`data/change-cause/narratives/<slug>.json`).
 * Lets the panel resolve a NarrativeRecord for every displayable change
 * without shipping the full table to the browser.
 */
export interface EntityNarrativeChunk {
  version: number;
  generatedAt: string;
  entityId: string;
  narratives: NarrativeRecord[];
}
