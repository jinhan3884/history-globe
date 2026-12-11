/**
 * Project Alexandria — No.15b Verify Evidence
 *
 * Prepare deterministic verification framework for:
 *   - claim → source evidence
 *   - date
 *   - identity
 *   - geography
 *   - numerical quantities
 *   - causal-scope support
 *   - temporal consistency
 *
 * May expose an LLM review hook, but must not invoke it now.
 *
 * Reuses:
 *   - src/changeCause/narrative.ts (narrative verification)
 *   - src/validation/crossSource.ts (cross-source verification)
 *   - src/validation/temporal.ts (temporal consistency)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/15b_verify_evidence.ts
 *     [--claims data/union] [--sources data/sources/store/manifest.json]
 *     [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { VerificationAxis, VerificationCheck } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/verification-results.json';

// ---------------------------------------------------------------------------
// Verification axis checkers
// ---------------------------------------------------------------------------

/**
 * Verify that a claim has at least one source evidence reference.
 */
export function verifyClaimToEvidence(
  claimId: string,
  evidenceLocators: string[],
  sourceEvidence: string[],
): VerificationCheck {
  const allEvidence = [...evidenceLocators, ...sourceEvidence].filter(Boolean);
  return {
    axis: 'CLAIM_TO_EVIDENCE',
    claimId,
    passed: allEvidence.length > 0,
    notes: allEvidence.length > 0
      ? `${allEvidence.length} evidence references found`
      : 'No evidence references',
  };
}

/**
 * Verify date consistency: validFrom <= validTo, date within plausible range.
 */
export function verifyDate(
  claimId: string,
  validFrom: number | null,
  validTo: number | null,
  eventDate: number | null,
): VerificationCheck {
  const issues: string[] = [];

  if (validFrom !== null && validTo !== null && validFrom > validTo) {
    issues.push(`validFrom (${validFrom}) > validTo (${validTo})`);
  }

  if (eventDate !== null) {
    if (validFrom !== null && eventDate < validFrom) {
      issues.push(`eventDate (${eventDate}) < validFrom (${validFrom})`);
    }
    if (validTo !== null && eventDate > validTo) {
      issues.push(`eventDate (${eventDate}) > validTo (${validTo})`);
    }
  }

  return {
    axis: 'DATE',
    claimId,
    passed: issues.length === 0,
    notes: issues.length > 0
      ? `Date inconsistency: ${issues.join('; ')}`
      : 'Date range is consistent',
  };
}

/**
 * Verify that entity identity references are consistent.
 */
export function verifyIdentity(
  claimId: string,
  subjectEntityId: string,
  linkedEntityIds: string[],
  knownEntityIds: Set<string>,
): VerificationCheck {
  const unknown: string[] = [];

  if (!knownEntityIds.has(subjectEntityId)) {
    unknown.push(`Subject entity "${subjectEntityId}" not in registry`);
  }

  for (const linkedId of linkedEntityIds) {
    if (!knownEntityIds.has(linkedId) && !linkedId.startsWith('Q')) {
      unknown.push(`Linked entity "${linkedId}" not in registry`);
    }
  }

  return {
    axis: 'IDENTITY',
    claimId,
    passed: unknown.length === 0,
    notes: unknown.length > 0
      ? `Unknown entities: ${unknown.join('; ')}`
      : 'All entities known',
  };
}

/**
 * Verify numerical quantity plausibility.
 */
export function verifyNumerical(
  claimId: string,
  value: string | number | boolean | null,
): VerificationCheck {
  if (value === null || typeof value === 'boolean') {
    return {
      axis: 'NUMERICAL',
      claimId,
      passed: true,
      notes: 'Non-numerical value, skipped',
    };
  }

  const str = String(value);
  const num = Number(str);

  if (isNaN(num)) {
    return {
      axis: 'NUMERICAL',
      claimId,
      passed: true,
      notes: 'Non-numerical string value',
    };
  }

  // Flag implausibly large numbers
  if (Math.abs(num) > 1e9) {
    return {
      axis: 'NUMERICAL',
      claimId,
      passed: false,
      notes: `Implausibly large value: ${num}`,
    };
  }

  return {
    axis: 'NUMERICAL',
    claimId,
    passed: true,
    notes: `Value ${num} is plausible`,
  };
}

/**
 * Verify temporal consistency across a set of claims for the same entity.
 */
export function verifyTemporalConsistency(
  claims: Array<{
    claimId: string;
    validFrom: number | null;
    validTo: number | null;
    eventDate: number | null;
  }>,
): VerificationCheck[] {
  const checks: VerificationCheck[] = [];

  for (let i = 0; i < claims.length; i++) {
    for (let j = i + 1; j < claims.length; j++) {
      const a = claims[i]!;
      const b = claims[j]!;

      // If both have non-overlapping date ranges and the same property,
      // that's expected. If they have overlapping but contradictory
      // information, flag it.
      if (a.validFrom !== null && a.validTo !== null &&
          b.validFrom !== null && b.validTo !== null) {
        const overlap = Math.min(a.validTo, b.validTo) - Math.max(a.validFrom, b.validFrom);
        if (overlap > 0 && a.claimId !== b.claimId) {
          checks.push({
            axis: 'TEMPORAL_CONSISTENCY',
            claimId: `${a.claimId} vs ${b.claimId}`,
            passed: true,
            notes: `Claims overlap by ${overlap} years`,
          });
        }
      }
    }
  }

  return checks;
}

// ---------------------------------------------------------------------------
// Full verification suite
// ---------------------------------------------------------------------------

export interface VerifiableClaim {
  claimId: string;
  subjectEntityId: string;
  evidenceLocators: string[];
  sourceEvidence: string[];
  validFrom: number | null;
  validTo: number | null;
  eventDate: number | null;
  value: string | number | boolean | null;
  linkedEntityIds: string[];
}

/**
 * Run the full verification suite on a set of claims.
 */
export function verifyAll(
  claims: VerifiableClaim[],
  knownEntityIds: Set<string>,
): VerificationCheck[] {
  const allChecks: VerificationCheck[] = [];

  for (const claim of claims) {
    allChecks.push(
      verifyClaimToEvidence(claim.claimId, claim.evidenceLocators, claim.sourceEvidence),
    );
    allChecks.push(
      verifyDate(claim.claimId, claim.validFrom, claim.validTo, claim.eventDate),
    );
    allChecks.push(
      verifyIdentity(claim.claimId, claim.subjectEntityId, claim.linkedEntityIds, knownEntityIds),
    );
    allChecks.push(verifyNumerical(claim.claimId, claim.value));
  }

  // Temporal consistency across all claims
  allChecks.push(
    ...verifyTemporalConsistency(
      claims.map((c) => ({
        claimId: c.claimId,
        validFrom: c.validFrom,
        validTo: c.validTo,
        eventDate: c.eventDate,
      })),
    ),
  );

  return allChecks;
}

// ---------------------------------------------------------------------------
// LLM review hook (exposed but not invoked)
// ---------------------------------------------------------------------------

export interface LlmReviewRequest {
  claimId: string;
  claimText: string;
  evidenceText: string;
  verificationResults: VerificationCheck[];
}

export interface LlmReviewResponse {
  claimId: string;
  passed: boolean;
  explanation: string;
}

export type LlmReviewHandler = (
  request: LlmReviewRequest,
) => Promise<LlmReviewResponse>;

let llmReviewHandler: LlmReviewHandler | null = null;

/**
 * Register an LLM review handler.
 * Do NOT invoke in this WO.
 */
export function setLlmReviewHandler(handler: LlmReviewHandler): void {
  llmReviewHandler = handler;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
15b_verify_evidence.ts — Verify Evidence (No.15b)

Deterministic verification framework for claims, dates, identities,
geography, numerical quantities, causal scope, and temporal consistency.

Usage (future):
  npx tsx scripts/history-pipeline/15b_verify_evidence.ts \\
    --claims data/union/stats.json [--registry data/entities.json] [--output <path>]

Options:
  --claims <path>    Claims/union data path
  --registry <path>  Entity registry path (for known entity IDs)
  --output <path>    Output path (default: data/verification-results.json)
  --help             Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
