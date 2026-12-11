/**
 * Project Alexandria — Historical Data Pipeline v1.0
 *
 * Shared schemas for pipeline scripts No.3–No.21.
 *
 * Design principle: reuse existing types (src/kg/types.ts,
 * src/changeCause/types.ts, src/knowledge/types.ts, src/validation/types.ts)
 * where the existing type is compatible. This file defines pipeline-specific
 * types that either extend or are not covered by existing types.
 *
 * All dates use astronomical year numbering (BC negative, e.g. -3000).
 */

// ---------------------------------------------------------------------------
// Re-exports from existing type systems (consumed by pipeline scripts)
// ---------------------------------------------------------------------------

import type {
  HistoryEntity,
  EntityRegistry,
  MatchStatus,
} from '../../src/knowledge/types';

import type {
  ChangeRecord,
  ObservationRecord,
  ChangeCauseRecord,
  SourceEvidenceRecord,
  DriverRecord,
  NarrativeRecord,
} from '../../src/changeCause/types';

import type {
  KGNode,
  KGEdge,
  Provenance,
  TemporalValue,
} from '../../src/kg/types';

import type { ValidationStatus } from '../../src/validation/types';

export type {
  HistoryEntity,
  EntityRegistry,
  MatchStatus,
  ChangeRecord,
  ObservationRecord,
  ChangeCauseRecord,
  SourceEvidenceRecord,
  DriverRecord,
  NarrativeRecord,
  KGNode,
  KGEdge,
  Provenance,
  TemporalValue,
  ValidationStatus,
};

// ---------------------------------------------------------------------------
// 3. Source Collection types
// ---------------------------------------------------------------------------

/** Retrieval status for a single source entity. */
export type RetrievalStatus =
  | 'NOT_ATTEMPTED'
  | 'FETCHED'
  | 'INSPECTED'
  | 'USED'
  | 'INSPECTED_NO_RELEVANT_FACTS'
  | 'UNAVAILABLE_AFTER_ATTEMPT'
  | 'AMBIGUOUS_MAPPING'
  | 'RETRIEVAL_FAILED'
  | 'INCOMPLETE_RETRIEVAL';

/** A paragraph within a section, with stable ID and source order. */
export interface WikipediaParagraph {
  paragraphId: string;
  sourceOrder: number;
  text: string;
}

/** Section role for downstream filtering. */
export type SectionRole =
  | 'CONTENT'
  | 'REFERENCES'
  | 'FURTHER_READING'
  | 'EXTERNAL_LINKS'
  | 'SEE_ALSO'
  | 'NAVIGATION'
  | 'OTHER';

/** Wikipedia article section hierarchy. */
export interface WikipediaSection {
  /** Stable section identifier (pageId + anchor). */
  id?: string;
  /** Section title (e.g. "History", "Middle Ages"). */
  title: string;
  /** HTML anchor (for deep linking). */
  anchor: string;
  /** Section level (2 = top-level section, 3 = subsection, etc.). */
  level: number;
  /** Body text of the section, stripped of markup, with paragraph boundaries preserved (\n\n). */
  body: string;
  /** Child subsections in canonical hierarchy (never duplicated). */
  subsections: WikipediaSection[];
  /** Position in source heading order (0-based). */
  sourceOrder: number;
  /** Paragraphs with stable IDs, if extracted. */
  paragraphs?: WikipediaParagraph[];
  /** Section semantic role for downstream filtering. */
  sectionRole?: SectionRole;
  /** Whether this section should be included in historical fact extraction. */
  includeInHistoricalExtraction?: boolean;
}

/** Collection metrics for a Wikipedia article. */
export interface WikipediaMetrics {
  schemaVersion: number;
  collectorVersion: string;
  sectionCount: number;
  nonEmptyBodySectionCount: number;
  contentSectionCount: number;
  excludedUtilitySectionCount: number;
  leadCharacterCount: number;
  sectionBodyCharacterCount: number;
  contentBodyCharacterCount: number;
  totalTextCharacterCount: number;
  leadParagraphCount: number;
  sectionParagraphCount: number;
  totalParagraphCount: number;
  historySectionFound: boolean;
  historyBodyCharacterCount: number;
  historyParagraphCount: number;
  historySubtreeCharacterCount: number;
  historySubtreeParagraphCount: number;
  cleanupRemovedCharacterCount: number;
  /** Extraction-eligible paragraph quality counts. */
  eligibleParagraphCount: number;
  cleanParagraphCount: number;
  repairedParagraphCount: number;
  rejectedNonProseParagraphCount: number;
  failedResidualParagraphCount: number;
  residualMarkupMatchCountBeforeRepair: number;
  residualMarkupMatchCountAfterRepair: number;
  serializationResidueCountAfterRepair: number;
  duplicateMetadataCountAfterRepair: number;
  nonProseDetectedCount: number;
  acceptancePassed: boolean;
  /** Recursive coverage metrics */
  totalRecursiveSectionCount: number;
  totalRecursiveParagraphCount: number;
  eligibleRecursiveParagraphCount: number;
  excludedRecursiveParagraphCount: number;
}

/** Retrieved Wikipedia article metadata + content. */
export interface WikipediaArticle {
  schemaVersion: number;
  collectorVersion: string;
  pageId: number;
  revisionId: number;
  title: string;
  canonicalUrl: string;
  language: string;
  /** Lead section prose (text before the first heading). */
  lead: string;
  /** Lead paragraphs with stable IDs. */
  leadParagraphs?: WikipediaParagraph[];
  /** Section tree in canonical hierarchy. */
  sections: WikipediaSection[];
  /** Short description / extract (from REST API summary). */
  summary: string | null;
  /** Entity IDs this article maps to. */
  entityIds: string[];
  /** Collection timestamp. */
  fetchedAt: string;
  /** Source resolution metadata. */
  sourceMetadata: {
    haEntityId?: string;
    registryName?: string;
    requestedTitle?: string;
    resolvedTitle?: string;
    canonicalTitle: string;
    redirectFrom?: string;
    revisionId: number;
    pageId: number;
  };
  /** Collection quality metrics. */
  metrics: WikipediaMetrics;
  /** Execution audit metadata. */
  executionMetadata?: {
    collectorVersion: string;
    sourceFingerprint: string;
    runtimeEntry: string;
    executionMode: string;
    cacheMode: string;
  };
}

/** Wikidata claim snapshot (the raw JSON structure). */
export interface WikidataEntitySnapshot {
  qid: string;
  labels: Record<string, { value: string }>;
  descriptions: Record<string, { value: string }>;
  claims: Record<string, unknown[]>;
  sitelinks: Record<string, { site: string; title: string }>;
  retrievedAt: string;
}

/** OHM feature record. */
export interface OhmFeature {
  id: string | number;
  type: string;
  geometry: unknown;
  tags: Record<string, string>;
  startDate: string | null;
  endDate: string | null;
  sourceTags: string[];
  wikidataId: string | null;
  wikipediaTitle: string | null;
  chronologyRelations: Array<{
    relation: string;
    targetId: string | number;
  }>;
}

// ---------------------------------------------------------------------------
// 4. Raw Source Store types
// ---------------------------------------------------------------------------

export type SourceType = 'wikipedia' | 'wikidata' | 'ohm';

export interface RawSourceRecord {
  /** Globally unique source ID. */
  sourceId: string;
  sourceType: SourceType;
  /** Candidate HA entity IDs this source maps to. */
  entityIds: string[];
  url: string;
  revision: string | number | null;
  retrievedAt: string;
  /** Path to the raw body/payload on disk (relative to project root). */
  payloadPath: string | null;
  /** SHA-256 checksum/fingerprint of the raw payload. */
  checksum: string;
  language: string | null;
  metadata: Record<string, unknown>;
  retrievalStatus: RetrievalStatus;
}

// ---------------------------------------------------------------------------
// 5. Entity Resolution types
// ---------------------------------------------------------------------------

export type ResolutionStatus =
  | 'CONFIRMED'
  | 'PROBABLE'
  | 'AMBIGUOUS'
  | 'UNMATCHED'
  | 'WRONG_ENTITY';

export interface EntityResolution {
  entityId: string;
  wikipediaPages: string[];
  wikidataQids: string[];
  ohmObjectIds: (string | number)[];
  resolutionStatus: ResolutionStatus;
  confidence: number | null;
  /** Method/evidence used for resolution. */
  method: string;
  /** Human-readable explanation. */
  notes: string;
}

// ---------------------------------------------------------------------------
// 6. Historical Fact / Event / State / Process types
// ---------------------------------------------------------------------------

export type FactType =
  | 'HISTORICAL_FACT'
  | 'HISTORICAL_EVENT'
  | 'HISTORICAL_STATE'
  | 'HISTORICAL_PROCESS';

export type ExtractionConfidence =
  | 'HIGH'
  | 'MEDIUM'
  | 'LOW'
  | 'INFERRED'
  | 'UNCERTAIN';

export interface HistoricalFact {
  factId: string;
  factType: FactType;
  subjectEntityId: string;
  property: string;
  value: string | number | boolean | null;
  /** For Wikidata: the property PID. */
  propertyId: string | null;
  /** Source passage/statement IDs. */
  sourcePassageIds: string[];
  /** Article/section/subsection provenance. */
  articleTitle: string | null;
  sectionTitle: string | null;
  subsectionTitle: string | null;
  /** Evidence text locator (e.g. "History § Middle Ages ¶3"). */
  evidenceLocator: string | null;
  /** Temporal hints from the source. */
  temporalHint: string | null;
  validFrom: number | null;
  validTo: number | null;
  eventDate: number | null;
  temporalPrecision: TemporalPrecision;
  temporalCertainty: TemporalCertainty;
  temporalSource: string | null;
  extractionConfidence: ExtractionConfidence;
  /** Unresolved fields the extraction could not parse. */
  unresolvedFields: string[];
  /** Wikidata statement ID, if applicable. */
  sourceStatementId: string | null;
  /** Qualifier summary for Wikidata claims. */
  qualifiers: string[];
  /** Reference summary for Wikidata claims. */
  references: string[];
  rank: string | null;
  /** Linked entity IDs (e.g. predecessor/successor QIDs). */
  linkedEntityIds: string[];
}

// ---------------------------------------------------------------------------
// 7. Temporal Normalization types
// ---------------------------------------------------------------------------

export type TemporalKind =
  | 'POINT_EVENT'
  | 'DURATION_EVENT'
  | 'STATE'
  | 'PROCESS'
  | 'UNDATED_CONTEXT';

export type TemporalPrecision =
  | 'EXACT'
  | 'APPROXIMATE'
  | 'INFERRED_FROM_SECTION'
  | 'INFERRED_FROM_CONTEXT'
  | 'UNKNOWN';

export type TemporalCertainty =
  | 'CERTAIN'
  | 'PROBABLE'
  | 'AMBIGUOUS'
  | 'CONFLICTING'
  | 'UNKNOWN';

export interface TemporalNormalization {
  factId: string;
  temporalKind: TemporalKind;
  validFrom: number | null;
  validTo: number | null;
  eventDate: number | null;
  temporalPrecision: TemporalPrecision;
  temporalCertainty: TemporalCertainty;
  temporalSource: string | null;
  /** Raw temporal text before normalization. */
  rawTemporalText: string | null;
}

// ---------------------------------------------------------------------------
// 8. Entity Historical Timeline types
// ---------------------------------------------------------------------------

export interface EntityHistoricalTimeline {
  entityId: string;
  entityName: string;
  items: HistoricalFact[];
  /** Source provenance per item. */
  sourceProvenance: Record<string, string[]>;
}

// ---------------------------------------------------------------------------
// 9. Temporal Slicing / Alignment types
// ---------------------------------------------------------------------------

export type TemporalRelationship =
  | 'WITHIN'
  | 'OVERLAPS'
  | 'STARTS_IN'
  | 'ENDS_IN'
  | 'SPANS'
  | 'CONTEXT_FOR';

export interface IntervalFactAssignment {
  entityId: string;
  intervalStart: number;
  intervalEnd: number;
  factId: string;
  temporalRelationship: TemporalRelationship;
  assignmentConfidence: TemporalCertainty;
}

// ---------------------------------------------------------------------------
// 10. Historical Interval Package
// ---------------------------------------------------------------------------

export interface HistoricalIntervalPackage {
  entityId: string;
  intervalStart: number;
  intervalEnd: number;
  spatialState: unknown; // Referenced, not copied
  wikipediaFacts: HistoricalFact[];
  wikidataFacts: HistoricalFact[];
  ohmFacts: HistoricalFact[];
  haKgFacts: HistoricalFact[];
  temporalAssignments: IntervalFactAssignment[];
  conflicts: string[];
  uncertainties: string[];
  sourceEvidence: string[];
}

// ---------------------------------------------------------------------------
// 11. Union types
// ---------------------------------------------------------------------------

export interface UnionFact {
  factId: string;
  source: 'wikipedia' | 'wikidata' | 'ohm' | 'ha_kg';
  fact: HistoricalFact;
  /** Whether this fact was merged with an equivalent from another source. */
  mergedWith: string[];
  /** Disposition: why this fact was accepted or rejected. */
  disposition: string;
}

export interface UnionDispositionLedger {
  accepted: UnionFact[];
  rejected: UnionFact[];
  merged: UnionFact[];
}

// ---------------------------------------------------------------------------
// 14. Cause Research types
// ---------------------------------------------------------------------------

export type ResearchStatus =
  | 'RESEARCHED'
  | 'UNKNOWN_AFTER_RESEARCH'
  | 'PARTIALLY_RESEARCHED'
  | 'NOT_RESEARCHED'
  | 'RETRIEVAL_FAILED';

export interface CauseResearchTask {
  changeId: string;
  entityId: string;
  evidenceBundle: string[];
  researchStatus: ResearchStatus;
  notes: string;
}

// ---------------------------------------------------------------------------
// 15. Driver + Evidence types
// ---------------------------------------------------------------------------

export type DriverCategory =
  | 'POLITICAL'
  | 'STRATEGIC_SECURITY'
  | 'ECONOMIC'
  | 'SOCIAL'
  | 'RELIGIOUS'
  | 'DYNASTIC'
  | 'COLONIAL'
  | 'INSTITUTIONAL'
  | 'OTHER';

export interface DriverResearchTask {
  causeId: string;
  driverCategory: DriverCategory;
  evidenceBundle: string[];
  researchStatus: ResearchStatus;
}

export type VerificationAxis =
  | 'CLAIM_TO_EVIDENCE'
  | 'DATE'
  | 'IDENTITY'
  | 'GEOGRAPHY'
  | 'NUMERICAL'
  | 'CAUSAL_SCOPE'
  | 'TEMPORAL_CONSISTENCY';

export interface VerificationCheck {
  axis: VerificationAxis;
  claimId: string;
  passed: boolean;
  notes: string;
}

// ---------------------------------------------------------------------------
// 16. Narrative Authoring types
// ---------------------------------------------------------------------------

export interface NarrativeChunk {
  chunkId: string;
  entityId: string;
  intervalStart: number;
  intervalEnd: number;
  observation: ObservationRecord[];
  change: ChangeRecord[];
  cause: ChangeCauseRecord[];
  driver: DriverRecord[];
  /** Claim IDs attached to the output narrative sections. */
  claimIds: string[];
  narrativeText: string | null;
  authoringStatus: 'PENDING' | 'AUTHORED' | 'VERIFIED' | 'REJECTED';
}

// ---------------------------------------------------------------------------
// 17. Narrative Completeness types
// ---------------------------------------------------------------------------

export type CoverageStatus =
  | 'REPRESENTED'
  | 'JUSTIFIED_OMISSION'
  | 'MISSING'
  | 'UNSUPPORTED';

export interface FactCoverage {
  factId: string;
  source: 'wikipedia' | 'wikidata' | 'ohm' | 'ha_kg';
  coverageStatus: CoverageStatus;
  narrativeChunkId: string | null;
  justification: string | null;
}

// ---------------------------------------------------------------------------
// 18. Runtime / Export types
// ---------------------------------------------------------------------------

export interface RuntimeIndexEntry {
  entityId: string;
  year: number;
  intervalStart: number;
  intervalEnd: number;
  packagePath: string;
  narrativePath: string | null;
  dataPath: string;
  sourcesPath: string;
}

export interface RuntimeIndex {
  entries: RuntimeIndexEntry[];
  generatedAt: string;
  version: number;
}

// ---------------------------------------------------------------------------
// 19. History Runtime Adapter types
// ---------------------------------------------------------------------------

export interface HistoryRuntimeRecord {
  entityId: string;
  selectedYear: number;
  resolvedInterval: {
    start: number;
    end: number;
  };
  historicalAccount: string | null;
  data: HistoricalIntervalPackage | null;
  sources: RawSourceRecord[];
}

// ---------------------------------------------------------------------------
// 21. Incremental Update types
// ---------------------------------------------------------------------------

export type DependencyNode =
  | 'raw_source'
  | 'normalized_fact'
  | 'timeline'
  | 'interval_package'
  | 'union_reasoning'
  | 'narrative'
  | 'runtime_index';

export interface FingerprintRecord {
  nodeId: string;
  dependencyNode: DependencyNode;
  fingerprint: string;
  updatedAt: string;
}

export interface InvalidationRecord {
  nodeId: string;
  dependencyNode: DependencyNode;
  reason: string;
  requiresRebuild: DependencyNode[];
}
