/**
 * WO Korea-1500 — ledger data model (§4 of the work order).
 *
 * The pilot publishes a small, evidence-linked record set for one region
 * (Joseon, atlas entity `ha:polity:korea`) and two windows. Every field the
 * work order requires is represented explicitly, including the ones that
 * exist to *stop* unsupported claims:
 *
 *  - `sourcePeriodText` keeps the source's own date wording (lunar dates,
 *    왕대 year counts) verbatim; `startYear`/`endYear` never invent a value.
 *  - `precision` guards against promoting a century or "around" into a year.
 *  - `spatialRelation` separates a polity-level statement from a located one;
 *    only a located record may be drawn on the globe.
 *  - `discovery` records how the record was first found, so the metrics can
 *    separate wiki-derived rows from independently discovered ones and from
 *    the fixed comparison samples.
 */

import type { LedgerInterval, RecordKind, TemporalPrecision } from './window';

export type { RecordKind, TemporalPrecision };

/** How the record was first discovered. */
export type DiscoveryPath =
  | 'WIKI_BASELINE'
  | 'INDEPENDENT_SEARCH'
  | 'FIXED_SAMPLE_REGRESSION'
  | 'ENRICHMENT';

/** Whether the record may appear in the published panel. */
export type ReviewStatus = 'ADOPTED' | 'HELD' | 'REJECTED';

/** How confidently the record's place can be drawn. */
export type SpatialRelation =
  | 'POLITY_LEVEL'
  | 'POINT_NAME'
  | 'MULTI_SITE'
  | 'EXTERNAL_IMPACT';

export interface EvidenceRef {
  sourceId: string;
  /** Where in the document the claim sits (heading, statement id, article id). */
  locator: string;
  /** Verbatim excerpt supporting the claim. */
  excerpt: string;
}

export interface SourceEntry {
  sourceId: string;
  url: string;
  docTitle: string;
  publisher: string;
  lang: string | null;
  /** Wikipedia revision id / Wikidata statement date / retrieval timestamp. */
  revisionId: number | null;
  retrievedAt: string;
  /** Pinned snapshot on disk, when this repo holds one. */
  pinnedPath: string | null;
  notes: string;
}

export interface EventRecord extends LedgerInterval {
  recordId: string;
  /** Family id used to count unique events separately from display rows. */
  caseId: string;
  label: string;
  labelEn: string | null;
  type: string;
  agent: string;
  kind: RecordKind;
  /** The source's own date wording, verbatim. */
  sourcePeriodText: string;
  placeName: string | null;
  /** Corridor between the place evidence and the polygon. */
  spatialRelation: SpatialRelation;
  evidenceIds: string[];
  discovery: DiscoveryPath;
  /** Discovery paths of every row folded into this record (audit metric). */
  discoveryAll: DiscoveryPath[];
  /** Producer of the row (research slice / fixture author). */
  producer: string;
  reviewStatus: ReviewStatus;
  /** True when the row is cleared for the panel. */
  published: boolean;
  /** Records folded into this one during the merge, for audit. */
  mergedFrom: string[];
  clusterKey: string;
  notes: string;
}

export interface HoldRecord {
  holdId: string;
  candidateLabel: string;
  whyHeld: string;
  evidenceIds: string[];
  producer: string;
}

export interface SearchLogEntry {
  query: string;
  targetWindow: string;
  path: string;
  resultUrls: string[];
  decision: string;
  reason: string;
  producer: string;
}

export interface NarrativeSentence {
  text: string;
  claimIds: string[];
  evidenceIds: string[];
}

export interface NarrativeDoc {
  narrativeId: string;
  window: string;
  headline: string;
  sentences: NarrativeSentence[];
  dataNote: string;
  coverageNote: string;
  producedBy: string;
  verified: boolean;
}

export interface KoreaPilotLedger {
  schemaVersion: number;
  generatedAt: string;
  region: RegionScope;
  records: EventRecord[];
  sources: SourceEntry[];
  holds: HoldRecord[];
  searchLog: SearchLogEntry[];
  narratives: NarrativeDoc[];
  mergeReport: string[];
}

export interface RegionScope {
  pilot: string;
  entityId: string;
  clickedFeatureName: string;
  polityLabel: string;
  wikidataId: string | null;
  sourceBoundaryYear: number;
  geometrySha256: string;
  bounds: { minLon: number; minLat: number; maxLon: number; maxLat: number } | null;
  windows: { label: string; from: number; toExclusive: number }[];
  notes: string;
}

/** Runtime payload the panel fetches (kept small; the full ledger stays in data/). */
export interface KoreaPilotPayload {
  schemaVersion: number;
  region: RegionScope;
  records: EventRecord[];
  sources: SourceEntry[];
  narratives: NarrativeDoc[];
}
