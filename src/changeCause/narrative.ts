/**
 * WO-C1/HF1/N1/N2 — deterministic narrative generator.
 *
 * N2 supersedes prior voice rules: the narrator is a neutral historical
 * researcher explaining history, never History Atlas/dataset/map/pipeline.
 * "WRITE HISTORY, NOT THE DATABASE."
 *
 * - Every record is classified HISTORICAL_TRANSITION (measured shift between
 *   two genuine states) or DATASET_BOUNDARY (first/last spatial observation).
 * - HISTORICAL_TRANSITION: Observation → Change → Cause (researched result)
 *   → Driver (only with stored evidence) → historical connection.
 * - DATASET_BOUNDARY: the real historical state at that date; no invented
 *   foundation/dissolution; cause_status NOT_APPLICABLE_DATASET_BOUNDARY.
 * - All dataset/method commentary lives in `data_note`, never in prose.
 * - Voice linter (WO-N2 §16): no "the atlas", "History Atlas", "the dataset",
 *   "the map shows", "recorded slice", "research product", … in prose.
 */
import type {
  ChangeCauseRecord,
  ChangeRecord,
  CausalStatus,
  DriverRecord,
  DriverStatus,
  EntityRecord,
  EventRecord,
  NarrativeClassification,
  NarrativeMode,
  NarrativeRecord,
  ObservationRecord,
  ResearchStatus,
  SourceEvidenceRecord,
} from './types';
import { CAUSE_TYPE_LABEL } from './types';
import { regionLabel } from './region';

export interface EntityHistoricalContext {
  /** Condensed historical-status sentence for the entity (source-derived). */
  historicalStatus: string | null;
}

export interface NarrativeInputs {
  change: ChangeRecord;
  entity: EntityRecord;
  fromObservation: ObservationRecord | null;
  toObservation: ObservationRecord | null;
  cause: ChangeCauseRecord | null;
  additionalCauses: ChangeCauseRecord[];
  event: EventRecord | null;
  driver: DriverRecord | null;
  /** SUPPORTS_CAUSE evidence rows for the primary cause. */
  evidence: SourceEvidenceRecord[];
  /** SUPPORTS_OBSERVATION evidence rows (historical-state sources). */
  observationEvidence: SourceEvidenceRecord[];
  /** Entity-level historical context from cached knowledge sources. */
  entityContext: EntityHistoricalContext;
}

export function formatYearLabel(year: number): string {
  return year < 0 ? `${-year} BCE` : `${year} CE`;
}

function fmtKm2(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M km²`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}k km²`;
  return `${Math.round(value)} km²`;
}

const PHRASE_BY_TYPE: Record<string, string> = {
  EXPANSION: 'expanded',
  CONTRACTION: 'contracted',
  MIXED_CHANGE: 'grew in some areas and shrank in others',
  FRAGMENTATION: 'broke apart into smaller held areas',
  MERGER: 'was enlarged through union with further territory',
  OTHER: 'changed',
};

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Mode resolution: CONFIRMED/PROBABLE require SUPPORTS_CAUSE evidence. */
export function resolveNarrativeMode(
  cause: ChangeCauseRecord | null,
  evidenceCount: number,
): NarrativeMode {
  if (!cause) return 'CHANGE_ONLY';
  if (
    cause.research_status === 'NOT_RESEARCHED' ||
    cause.causal_status === 'NOT_APPLICABLE_DATASET_BOUNDARY'
  )
    return 'CHANGE_ONLY';
  if (cause.cause_type === 'UNKNOWN' || cause.cause_type === 'UNKNOWN_AFTER_RESEARCH')
    return 'CHANGE_ONLY';
  if (cause.causal_status === 'DISPUTED') return 'DISPUTED_CAUSE';
  if (
    (cause.causal_status === 'CONFIRMED' || cause.causal_status === 'PROBABLE') &&
    evidenceCount > 0
  )
    return 'CAUSE_SUPPORTED';
  return 'CHANGE_ONLY';
}

function eventDatePhrase(event: EventRecord | null): string | null {
  if (!event || event.start_date === null) return null;
  return `${event.event_name} of ${formatYearLabel(event.start_date)}`;
}

/** Cause sentence — historical voice, researched result (WO-N2 §6/§9). */
function causeSentence(
  cause: ChangeCauseRecord,
  mode: NarrativeMode,
  event: EventRecord | null,
  entityName: string,
): string {
  const causeLabel = CAUSE_TYPE_LABEL[cause.cause_type].toLowerCase();
  const eventPhrase = eventDatePhrase(event);
  if (mode === 'CAUSE_SUPPORTED') {
    const isConfirmed = cause.causal_status === 'CONFIRMED';
    if (eventPhrase) {
      return isConfirmed
        ? `${eventPhrase} produced this shift for ${entityName}: sources record ${causeLabel} as the direct cause.`
        : `Sources connect ${eventPhrase} to this shift for ${entityName}, probably as ${causeLabel}; the attribution is source-supported but awaits human verification.`;
    }
    return isConfirmed
      ? `Historical sources record ${causeLabel} as the direct cause of this shift.`
      : `Sources point to ${causeLabel} as the probable direct cause of this shift, though the attribution has not been human-verified.`;
  }
  if (mode === 'DISPUTED_CAUSE') {
    return `Historians disagree over what directly produced this shift (recorded as disputed ${causeLabel}); no single cause is asserted here.`;
  }
  // Researched but unresolved (WO-N1 §9 / N2 §6): the research result itself.
  switch (cause.research_status) {
    case 'SEARCHED_NO_RELIABLE_CAUSE_FOUND':
    case 'SEARCHED_MULTIPLE_SOURCES':
      return 'Targeted research in the available sources has not yet identified the event directly responsible for this shift; its immediate cause remains open.';
    case 'REQUIRES_MANUAL_REVIEW':
      return 'Candidate causes appear in the sources but could not yet be verified; the immediate cause remains unresolved pending closer study.';
    default:
      return 'No direct cause has been established for this shift in the current research record.';
  }
}

/** Driver sentence — historical voice, only with stored evidence (WO-N2 §7). */
function driverSentence(driver: DriverRecord | null): string | null {
  if (!driver) return null;
  const isSupported = driver.driver_status === 'SUPPORTED';
  const isAsserted = isSupported || driver.driver_status === 'PROBABLE';
  if (!isAsserted) return null;
  if (driver.source_evidence_ids.length === 0) return null;
  if (driver.driver_summary) {
    return isSupported
      ? `Deeper context is documented: ${driver.driver_summary}.`
      : `Deeper context is suggested but not firmly documented: ${driver.driver_summary}.`;
  }
  return null;
}

/** Data note — dataset/method commentary (WO-N2 §3). */
export function buildDataNote(
  change: ChangeRecord,
  fromYear: number | null,
  toYear: number | null,
  event: EventRecord | null,
): string {
  const parts: string[] = [];
  if (change.change_type === 'APPEARANCE' && toYear !== null) {
    parts.push(
      `${formatYearLabel(toYear)} is the first available spatial observation for this entity in the current dataset; it is not a founding date.`,
    );
  } else if (change.change_type === 'OBSERVATION_END' && fromYear !== null) {
    parts.push(
      `${formatYearLabel(fromYear)} is the last available spatial observation for this entity in the current dataset; it is not a dissolution date.`,
    );
  }
  if (fromYear !== null && toYear !== null && fromYear !== toYear) {
    const eventYear = event?.start_date ?? null;
    const eventClause =
      eventYear !== null
        ? ` Event dates cited above come from the cited sources and may fall inside or outside this observation interval.`
        : ` Event dates cited above come from the cited sources; polygon observations are discrete map states, not continuous coverage.`;
    parts.push(
      `Territorial figures derive from a comparison of the ${formatYearLabel(fromYear)} and ${formatYearLabel(toYear)} spatial observations.${eventClause}`,
    );
  }
  parts.push(`Measurement confidence for this comparison: ${change.confidence.toFixed(2)}.`);
  return parts.join(' ');
}

/** Main generator. Returns null only when the change cannot be described safely. */
export function buildNarrative(inputs: NarrativeInputs): NarrativeRecord | null {
  const { change, entity, cause, event, driver } = inputs;
  if (!change || !entity) return null;
  const fromYear = inputs.fromObservation?.valid_from ?? null;
  const toYear = inputs.toObservation?.valid_from ?? null;
  const evidenceCount = inputs.evidence.length;
  const mode = resolveNarrativeMode(cause, evidenceCount);
  const isBoundary = change.change_type === 'APPEARANCE' || change.change_type === 'OBSERVATION_END';
  const classification: NarrativeClassification = isBoundary
    ? 'DATASET_BOUNDARY'
    : 'HISTORICAL_TRANSITION';
  const full = !isBoundary && cause !== null && cause.research_status !== 'NOT_RESEARCHED';
  const minWords = full ? 120 : 50;
  const maxWords = full && inputs.additionalCauses.length > 0 ? 300 : 220;
  const region = regionLabel(change.affected_region_label);
  const regionPhrase = region ? ` in ${region}` : '';
  const sentences: string[] = [];

  // --- Observation + Change (historical voice) -------------------------------
  const areaAfter = inputs.toObservation?.area_km2 ?? change.area_after_km2;
  const areaBefore = inputs.fromObservation?.area_km2 ?? change.area_before_km2;

  if (change.change_type === 'APPEARANCE') {
    if (toYear === null) return null;
    const status = inputs.entityContext.historicalStatus;
    if (status) {
      sentences.push(status);
    } else {
      sentences.push(
        `In ${formatYearLabel(toYear)}, ${entity.name} was the polity governing a territory${regionPhrase}.`,
      );
    }
    if (areaAfter !== null && areaAfter > 0)
      sentences.push(
        `Its extent at that date is measured at about ${fmtKm2(areaAfter)}.`,
      );
  } else if (change.change_type === 'OBSERVATION_END') {
    if (fromYear === null) return null;
    const status = inputs.entityContext.historicalStatus;
    if (status) {
      sentences.push(status);
    } else {
      sentences.push(
        `By ${formatYearLabel(fromYear)}, ${entity.name} held a territory${regionPhrase}.`,
      );
    }
    if (areaBefore !== null && areaBefore > 0)
      sentences.push(
        `Its extent at that date is measured at about ${fmtKm2(areaBefore)}.`,
      );
  } else {
    if (fromYear === null || toYear === null) return null;
    const phrase = PHRASE_BY_TYPE[change.change_type] ?? PHRASE_BY_TYPE.OTHER;
    if (change.change_type === 'STABLE') {
      sentences.push(
        `Between ${formatYearLabel(fromYear)} and ${formatYearLabel(toYear)}, ${entity.name}'s territory${regionPhrase} remained essentially unchanged.`,
      );
    } else {
      const netAbs = Math.abs(change.net_area_change_km2);
      const usefulMeasure =
        netAbs > 0
          ? ` — roughly ${fmtKm2(netAbs)} of net ${change.net_area_change_km2 > 0 ? 'gain' : 'loss'}`
          : '';
      sentences.push(
        `Between ${formatYearLabel(fromYear)} and ${formatYearLabel(toYear)}, ${entity.name}'s territory ${phrase}${usefulMeasure}.`,
      );
      if (change.area_added_km2 > 0 && change.area_lost_km2 > 0) {
        sentences.push(
          `The shift involved about ${fmtKm2(change.area_added_km2)} of new territory and ${fmtKm2(change.area_lost_km2)} of ground lost elsewhere.`,
        );
      }
    }
  }

  // --- Cause (research result; historical voice) -----------------------------
  if (cause) {
    sentences.push(causeSentence(cause, mode, event, entity.name));
  } else if (classification === 'HISTORICAL_TRANSITION') {
    sentences.push(
      'Research to date has not identified the event directly responsible for this shift; its immediate cause remains open.',
    );
  }

  // --- Additional causes/events (WO-N1 §7, kept) ------------------------------
  for (const extra of inputs.additionalCauses.slice(0, 2)) {
    if (extra.cause_type === 'UNKNOWN' || extra.cause_type === 'UNKNOWN_AFTER_RESEARCH') continue;
    sentences.push(
      `A second documented factor was ${CAUSE_TYPE_LABEL[extra.cause_type].toLowerCase()}.`,
    );
  }

  // --- Driver (only source-supported) -----------------------------------------
  const driverText = driverSentence(driver);
  if (driverText) sentences.push(driverText);

  // --- Connection (historical result; no map/database narrator) ---------------
  if (event && mode === 'CAUSE_SUPPORTED' && toYear !== null && fromYear !== null) {
    sentences.push(
      `The extent held in ${formatYearLabel(toYear)} reflects the situation after ${event.event_name}.`,
    );
  }

  // --- Word-floor top-up (historical voice, record-derived pool) --------------
  let summary = sentences.join(' ');
  if (countWords(summary) < minWords) {
    const pool: string[] = [
      isBoundary
        ? `The figures above are planar approximations of the historical map states used for this comparison; finer political detail for this period is not available in the current research record.`
        : `The figures above are planar approximations of the historical map states used for this comparison.`,
      cause && cause.research_status !== 'NOT_RESEARCHED'
        ? `Research into this shift remains active: ${cause.causal_status === 'UNKNOWN' || cause.cause_type === 'UNKNOWN_AFTER_RESEARCH' ? 'the immediate cause is currently unknown after research' : `its outcome is recorded as ${cause.causal_status.toLowerCase()}`}.`
        : `The historical circumstances behind this shift have not yet been established by research.`,
      region
        ? `The affected region is recorded as ${region}.`
        : `The affected region is recorded from the compared map states.`,
      fromYear !== null && toYear !== null
        ? `The two compared observations date to ${formatYearLabel(fromYear)} and ${formatYearLabel(toYear)} respectively.`
        : `A single dated observation anchors this boundary record.`,
      `Areas are computed from the historical map states and rounded for readability.`,
      `Sources cited under Sources supply the historical claims; the measurements come from the geometry comparison.`,
      `The measurement covers the entity's full recorded extent at both compared dates.`,
    ];
    let cursor = 0;
    while (countWords(sentences.join(' ')) < minWords && cursor < pool.length) {
      const candidate = pool[cursor]!;
      cursor += 1;
      if (!sentences.includes(candidate)) sentences.push(candidate);
    }
  }
  summary = sentences.join(' ');
  while (countWords(summary) > maxWords && detailPartsRemovable(sentences)) {
    removeDetailSentence(sentences);
    summary = sentences.join(' ');
  }

  const evidenceIds = [
    ...inputs.evidence.map((row) => row.evidence_id),
    ...inputs.observationEvidence.map((row) => row.evidence_id),
  ];
  const generatedFrom = [change.change_id];
  if (inputs.fromObservation) generatedFrom.push(inputs.fromObservation.observation_id);
  if (inputs.toObservation) generatedFrom.push(inputs.toObservation.observation_id);
  if (cause) generatedFrom.push(cause.change_cause_id);
  if (inputs.driver) generatedFrom.push(inputs.driver.driver_id);
  if (event) generatedFrom.push(event.event_id);
  generatedFrom.push(...evidenceIds);

  const driverStatus: DriverStatus | null = inputs.driver ? inputs.driver.driver_status : null;
  const verificationStatus =
    cause &&
    (cause.research_status === 'REQUIRES_MANUAL_REVIEW' ||
      cause.causal_status === 'DISPUTED' ||
      driverStatus === 'DISPUTED')
      ? 'REQUIRES_REVIEW'
      : 'VERIFIED';

  const dataNote = buildDataNote(change, fromYear, toYear, event);
  const headline = buildHeadline(entity.name, change, fromYear, toYear, event, classification);

  return {
    narrative_id: `narrative:${change.change_id}`,
    change_id: change.change_id,
    narrative_mode: mode,
    classification,
    headline,
    summary_text: summary,
    data_note: dataNote,
    generated_from_record_ids: generatedFrom,
    source_evidence_ids: evidenceIds,
    cause_status: isBoundary
      ? 'NOT_APPLICABLE_DATASET_BOUNDARY'
      : cause
        ? (cause.causal_status as CausalStatus)
        : null,
    research_status: cause ? (cause.research_status as ResearchStatus) : 'NOT_RESEARCHED',
    driver_status: driverStatus,
    verification_status: verificationStatus,
    word_count: countWords(summary),
  };
}

function detailSentenceIndexes(sentences: string[]): number[] {
  const indexes: number[] = [];
  sentences.forEach((sentence, index) => {
    if (sentence.startsWith('The shift involved')) indexes.push(index);
  });
  return indexes;
}

function detailPartsRemovable(sentences: string[]): boolean {
  return detailSentenceIndexes(sentences).length > 0;
}

function removeDetailSentence(sentences: string[]): void {
  const indexes = detailSentenceIndexes(sentences);
  if (indexes.length > 0) sentences.splice(indexes[indexes.length - 1]!, 1);
}

/** Headline (WO-N2 §12): factual; no dataset boundary wording. */
function buildHeadline(
  name: string,
  change: ChangeRecord,
  fromYear: number | null,
  toYear: number | null,
  event: EventRecord | null,
  classification: NarrativeClassification,
): string {
  if (event && event.start_date !== null) {
    return `${event.event_name}, ${formatYearLabel(event.start_date)}`;
  }
  if (classification === 'DATASET_BOUNDARY') {
    const year = toYear ?? fromYear;
    return year !== null ? `${name} in ${formatYearLabel(year)}` : name;
  }
  const span =
    fromYear !== null && toYear !== null
      ? `, ${formatYearLabel(fromYear)}–${formatYearLabel(toYear)}`
      : '';
  const kind =
    change.change_type === 'MIXED_CHANGE'
      ? 'Territorial shift'
      : change.change_type === 'STABLE'
        ? 'Stable territory'
        : change.change_type.charAt(0) + change.change_type.slice(1).toLowerCase().replaceAll('_', ' ');
  return `${kind} of ${name}${span}`;
}
