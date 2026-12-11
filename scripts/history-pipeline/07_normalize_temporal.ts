/**
 * Project Alexandria — No.7 Temporal Normalization
 *
 * Normalize historical items into temporal semantics:
 *   POINT_EVENT, DURATION_EVENT, STATE, PROCESS, UNDATED_CONTEXT
 *
 * Required fields:
 *   valid_from, valid_to, event_date, temporal_precision,
 *   temporal_certainty, temporal_source
 *
 * Certainty classes:
 *   EXACT, APPROXIMATE, INFERRED_FROM_SECTION,
 *   INFERRED_FROM_CONTEXT, UNKNOWN
 *
 * Design:
 *   - Deterministic date parsing first
 *   - Escalation interface for later local/cloud LLM use when textual
 *     temporal meaning is ambiguous
 *   - Do NOT call the model now
 *
 * Reuses:
 *   - scripts/research-n5/temporal-projection.ts (year extraction patterns)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/07_normalize_temporal.ts
 *     [--source data/normalized/wikidata-facts.json] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute normalization.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type {
  HistoricalFact,
  TemporalKind,
  TemporalNormalization,
  TemporalPrecision,
  TemporalCertainty,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/normalized/temporal-normalization.json';

// ---------------------------------------------------------------------------
// Year pattern for text-based temporal extraction
// ---------------------------------------------------------------------------

const YEAR_RE = /\b(\d{1,4})\s?(BCE?|CE|AD|BC)\b/gi;
const YEAR_ONLY_RE = /\b(\d{3,4})\b/g;
const RANGE_RE = /(\d{1,4})\s?(?:BCE?|CE|AD|BC)?\s*(?:–|-|to)\s*(\d{1,4})\s?(?:BCE?|CE|AD|BC)?/gi;
const CENTURY_RE = /(\d{1,2})(?:st|nd|rd|th)\s*(?:century|cent\.)/gi;
const MILLENNIUM_RE = /(\d{1,2})(?:st|nd|rd|th)\s*(?:millennium|millen\.)/gi;

// ---------------------------------------------------------------------------
// Temporal classification
// ---------------------------------------------------------------------------

/**
 * Classify a fact into a temporal kind based on its temporal fields.
 */
export function classifyTemporalKind(
  fact: HistoricalFact,
): TemporalKind {
  const hasValidFrom = fact.validFrom !== null;
  const hasValidTo = fact.validTo !== null;
  const hasEventDate = fact.eventDate !== null;

  if (hasEventDate && !hasValidFrom && !hasValidTo) {
    return 'POINT_EVENT';
  }

  if (hasValidFrom && hasValidTo) {
    if (fact.factType === 'HISTORICAL_EVENT') {
      return 'DURATION_EVENT';
    }
    if (fact.factType === 'HISTORICAL_STATE') {
      return 'STATE';
    }
    if (fact.factType === 'HISTORICAL_PROCESS') {
      return 'PROCESS';
    }
    return 'DURATION_EVENT';
  }

  if (hasValidFrom && !hasValidTo) {
    return 'PROCESS';
  }

  if (!hasValidFrom && !hasValidTo && !hasEventDate) {
    return 'UNDATED_CONTEXT';
  }

  return 'STATE';
}

// ---------------------------------------------------------------------------
// Deterministic date extraction from text
// ---------------------------------------------------------------------------

export interface ExtractedTemporalInfo {
  validFrom: number | null;
  validTo: number | null;
  eventDate: number | null;
  precision: TemporalPrecision;
  certainty: TemporalCertainty;
}

/**
 * Extract temporal information from a text string using deterministic patterns.
 */
export function extractTemporalFromText(
  text: string | null,
): ExtractedTemporalInfo {
  if (!text) {
    return {
      validFrom: null,
      validTo: null,
      eventDate: null,
      precision: 'UNKNOWN',
      certainty: 'UNKNOWN',
    };
  }

  // Check for explicit range first
  let rangeMatch: RegExpExecArray | null;
  RANGE_RE.lastIndex = 0;
  rangeMatch = RANGE_RE.exec(text);

  if (rangeMatch) {
    const from = parseYear(rangeMatch[1]!, rangeMatch[0]);
    const to = parseYear(rangeMatch[2]!, rangeMatch[0]);
    if (from !== null && to !== null) {
      return {
        validFrom: Math.min(from, to),
        validTo: Math.max(from, to),
        eventDate: null,
        precision: 'EXACT',
        certainty: 'CERTAIN',
      };
    }
  }

  // Check for century
  CENTURY_RE.lastIndex = 0;
  const centuryMatch = CENTURY_RE.exec(text);
  if (centuryMatch) {
    const century = parseInt(centuryMatch[1]!, 10);
    const from = (century - 1) * 100;
    const to = century * 100 - 1;
    return {
      validFrom: from,
      validTo: to,
      eventDate: null,
      precision: 'APPROXIMATE',
      certainty: 'APPROXIMATE',
    };
  }

  // Check for millennium
  MILLENNIUM_RE.lastIndex = 0;
  const millMatch = MILLENNIUM_RE.exec(text);
  if (millMatch) {
    const mill = parseInt(millMatch[1]!, 10);
    const from = (mill - 1) * 1000;
    const to = mill * 1000 - 1;
    return {
      validFrom: from,
      validTo: to,
      eventDate: null,
      precision: 'APPROXIMATE',
      certainty: 'APPROXIMATE',
    };
  }

  // Extract all years from text
  const years: number[] = [];
  let yearMatch: RegExpExecArray | null;
  YEAR_RE.lastIndex = 0;
  while ((yearMatch = YEAR_RE.exec(text)) !== null) {
    years.push(parseYear(yearMatch[1]!, yearMatch[2]!));
  }

  // If no era-qualified years, try bare 4-digit years
  if (years.length === 0) {
    YEAR_ONLY_RE.lastIndex = 0;
    while ((yearMatch = YEAR_ONLY_RE.exec(text)) !== null) {
      const y = parseInt(yearMatch[1]!, 10);
      // Only accept 1200-2100 as likely CE years
      if (y >= 1200 && y <= 2100) {
        years.push(y);
      }
    }
  }

  if (years.length === 0) {
    return {
      validFrom: null,
      validTo: null,
      eventDate: null,
      precision: 'UNKNOWN',
      certainty: 'UNKNOWN',
    };
  }

  const sorted = [...new Set(years)].sort((a, b) => a - b);

  if (sorted.length === 1) {
    return {
      validFrom: null,
      validTo: null,
      eventDate: sorted[0]!,
      precision: 'EXACT',
      certainty: 'CERTAIN',
    };
  }

  return {
    validFrom: sorted[0]!,
    validTo: sorted[sorted.length - 1]!,
    eventDate: null,
    precision: 'INFERRED_FROM_CONTEXT',
    certainty: 'PROBABLE',
  };
}

function parseYear(yearStr: string, eraStr: string): number {
  const num = parseInt(yearStr, 10);
  const era = eraStr.toUpperCase();
  if (era.includes('BC') || era.includes('BCE')) {
    return -num;
  }
  return num;
}

// ---------------------------------------------------------------------------
// Temporal normalization
// ---------------------------------------------------------------------------

/**
 * Normalize a single HistoricalFact's temporal fields.
 */
export function normalizeTemporal(fact: HistoricalFact): TemporalNormalization {
  // Use existing temporal fields if available
  if (fact.validFrom !== null || fact.validTo !== null || fact.eventDate !== null) {
    return {
      factId: fact.factId,
      temporalKind: classifyTemporalKind(fact),
      validFrom: fact.validFrom,
      validTo: fact.validTo,
      eventDate: fact.eventDate,
      temporalPrecision: fact.temporalPrecision,
      temporalCertainty: fact.temporalCertainty,
      temporalSource: fact.temporalSource ?? 'unknown',
      rawTemporalText: fact.temporalHint,
    };
  }

  // Try to extract from text
  const textToSearch = [
    fact.value?.toString() ?? '',
    fact.temporalHint ?? '',
    fact.sectionTitle ?? '',
    fact.evidenceLocator ?? '',
  ].join(' ');

  const extracted = extractTemporalFromText(textToSearch);

  return {
    factId: fact.factId,
    temporalKind: classifyTemporalKind({
      ...fact,
      validFrom: extracted.validFrom,
      validTo: extracted.validTo,
      eventDate: extracted.eventDate,
    }),
    validFrom: extracted.validFrom,
    validTo: extracted.validTo,
    eventDate: extracted.eventDate,
    temporalPrecision: extracted.precision,
    temporalCertainty: extracted.certainty,
    temporalSource: fact.temporalSource ?? 'extracted_from_text',
    rawTemporalText: fact.temporalHint ?? textToSearch.slice(0, 200),
  };
}

// ---------------------------------------------------------------------------
// Escalation interface (for future LLM use)
// ---------------------------------------------------------------------------

export interface TemporalEscalationRequest {
  factId: string;
  rawTemporalText: string;
  surroundingContext: string;
}

export interface TemporalEscalationResponse {
  validFrom: number | null;
  validTo: number | null;
  eventDate: number | null;
  precision: TemporalPrecision;
  certainty: TemporalCertainty;
  explanation: string;
}

export type TemporalEscalationHandler = (
  request: TemporalEscalationRequest,
) => Promise<TemporalEscalationResponse>;

/**
 * Register a handler for ambiguous temporal cases.
 * This is the escalation interface for later LLM use.
 * Do NOT call the model now.
 */
let escalationHandler: TemporalEscalationHandler | null = null;

export function setTemporalEscalationHandler(
  handler: TemporalEscalationHandler,
): void {
  escalationHandler = handler;
}

// ---------------------------------------------------------------------------
// Batch normalization
// ---------------------------------------------------------------------------

/**
 * Normalize temporal fields for a batch of facts.
 */
export function normalizeAllTemporal(
  facts: HistoricalFact[],
): TemporalNormalization[] {
  return facts.map(normalizeTemporal);
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
07_normalize_temporal.ts — Temporal Normalization (No.7)

Normalize historical items into temporal semantics.
Deterministic date parsing first; escalation interface for LLM use.

Usage (future):
  npx tsx scripts/history-pipeline/07_normalize_temporal.ts \\
    --source data/normalized/wikidata-facts.json [--output <path>]

Options:
  --source <path>    Input normalized facts JSON
  --output <path>    Output path (default: data/normalized/temporal-normalization.json)
  --help             Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute normalization.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
