/**
 * Project Alexandria — No.14 Cause Research Orchestrator
 *
 * Orchestration/research-queue script for identifying and managing Change
 * cause research.
 *
 * Responsibilities:
 *   - Identify Changes requiring Cause research
 *   - Assemble existing evidence for each Change
 *   - Generate source-research tasks
 *   - Distinguish researched vs not researched
 *   - Support multiple causes per change
 *   - Support partial causal explanation
 *   - Support UNKNOWN_AFTER_RESEARCH
 *   - Keep retrieval failure distinct from historical uncertainty
 *
 * No external research or LLM call in this WO.
 *
 * Reuses:
 *   - scripts/enrich-causes.ts (existing cause enrichment)
 *   - scripts/research-n1-causes.ts (N1 cause research pipeline)
 *   - src/changeCause/service.ts (cause research service)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/14_research_causes.ts
 *     [--changes data/changes.json] [--observations data/observations.json]
 *     [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { CauseResearchTask } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/cause-research';

// ---------------------------------------------------------------------------
// Cause research queue
// ---------------------------------------------------------------------------

export interface CauseResearchQueue {
  changes: Array<{
    changeId: string;
    entityId: string;
    description: string;
    requiresResearch: boolean;
    existingEvidence: string[];
    tasks: CauseResearchTask[];
  }>;
  stats: {
    totalChanges: number;
    requiresResearch: number;
    alreadyResearched: number;
  };
}

/**
 * Evaluate whether a change requires cause research.
 */
export function requiresCauseResearch(
  description: string,
  existingEvidence: string[],
): boolean {
  // Changes with no evidence always need research
  if (existingEvidence.length === 0) return true;

  // Changes whose description is purely territorial/structural
  // (no causal explanation) need research
  const causalKeywords = [
    'because',
    'due to',
    'following',
    'after',
    'caused by',
    'result of',
    'led to',
    'prompted',
    'triggered',
  ];
  const hasCausalExplanation = causalKeywords.some((kw) =>
    description.toLowerCase().includes(kw),
  );

  return !hasCausalExplanation;
}

/**
 * Assemble existing evidence for a change from observations and source
 * records.
 */
export function assembleEvidence(
  changeDescription: string,
  sourceEvidence: string[],
): string[] {
  const evidence: string[] = [...sourceEvidence];

  // Add the change description itself as a piece of evidence
  if (changeDescription) {
    evidence.push(`Change: ${changeDescription}`);
  }

  return evidence;
}

/**
 * Build the cause research queue from detected changes.
 */
export function buildResearchQueue(
  changes: Array<{
    entityId: string;
    changeType: string;
    description: string;
    evidence: string[];
  }>,
): CauseResearchQueue {
  const queue: CauseResearchQueue['changes'] = [];
  let requiresResearchCount = 0;
  let alreadyResearchedCount = 0;

  for (const change of changes) {
    const evidence = assembleEvidence(change.description, change.evidence);
    const needsResearch = requiresCauseResearch(change.description, evidence);

    if (needsResearch) {
      requiresResearchCount++;
    } else {
      alreadyResearchedCount++;
    }

    const tasks: CauseResearchTask[] = needsResearch
      ? [
          {
            changeId: change.changeType,
            entityId: change.entityId,
            evidenceBundle: evidence,
            researchStatus: 'NOT_RESEARCHED',
            notes: `Auto-queued: ${change.description}`,
          },
        ]
      : [];

    queue.push({
      changeId: change.changeType,
      entityId: change.entityId,
      description: change.description,
      requiresResearch: needsResearch,
      existingEvidence: evidence,
      tasks,
    });
  }

  return {
    changes: queue,
    stats: {
      totalChanges: changes.length,
      requiresResearch: requiresResearchCount,
      alreadyResearched: alreadyResearchedCount,
    },
  };
}

// ---------------------------------------------------------------------------
// Research status management
// ---------------------------------------------------------------------------

/**
 * Mark a research task as researched.
 */
export function markResearched(
  task: CauseResearchTask,
  result: 'RESEARCHED' | 'UNKNOWN_AFTER_RESEARCH' | 'PARTIALLY_RESEARCHED',
  notes: string,
): CauseResearchTask {
  return {
    ...task,
    researchStatus: result,
    notes: task.notes
      ? `${task.notes}; Research result: ${notes}`
      : `Research result: ${notes}`,
  };
}

/**
 * Mark a research task as failed.
 */
export function markRetrievalFailed(
  task: CauseResearchTask,
  reason: string,
): CauseResearchTask {
  return {
    ...task,
    researchStatus: 'RETRIEVAL_FAILED',
    notes: `Retrieval failed: ${reason}`,
  };
}

// ---------------------------------------------------------------------------
// Multi-cause support
// ---------------------------------------------------------------------------

/**
 * Add an additional cause task for a change.
 */
export function addCauseTask(
  queue: CauseResearchQueue,
  changeIndex: number,
  task: CauseResearchTask,
): CauseResearchQueue {
  const updated = [...queue.changes];
  if (updated[changeIndex]) {
    updated[changeIndex] = {
      ...updated[changeIndex]!,
      tasks: [...updated[changeIndex]!.tasks, task],
    };
  }
  return { ...queue, changes: updated };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
14_research_causes.ts — Cause Research Orchestrator (No.14)

Orchestration/research-queue script for Change cause research.

Reuses: scripts/enrich-causes.ts, scripts/research-n1-causes.ts

Usage (future):
  npx tsx scripts/history-pipeline/14_research_causes.ts \\
    --changes data/changes.json [--observations data/observations.json] [--output <dir>]

Options:
  --changes <path>       Changes JSON
  --observations <path>  Observations JSON (optional)
  --output <dir>         Output directory (default: data/cause-research)
  --help                 Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
