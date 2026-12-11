/**
 * Project Alexandria — No.15a Research Drivers
 *
 * Prepare driver-research tasks for:
 *   - political
 *   - strategic/security
 *   - economic
 *   - social
 *   - religious
 *   - dynastic
 *   - colonial
 *   - institutional
 *   - other source-supported contexts
 *
 * Important: Do not infer motive automatically from expansion, war, or
 * contraction alone. Drivers must be source-supported.
 *
 * Reuses:
 *   - scripts/research-n1-causes.ts (driver extraction patterns)
 *   - src/changeCause/types.ts (DriverType, DriverRecord)
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/15a_research_drivers.ts
 *     [--causes data/cause-research] [--output <path>] [--help]
 *
 * This WO authors the script only. Do NOT execute.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { DriverCategory, DriverResearchTask, ResearchStatus } from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_OUTPUT = 'data/driver-research.json';

// ---------------------------------------------------------------------------
// Driver classification
// ---------------------------------------------------------------------------

/**
 * Determine appropriate driver categories for a change based on its
 * description and evidence. Does NOT infer from expansion/war/contraction
 * alone.
 */
export function classifyDriverCategories(
  description: string,
  evidence: string[],
): DriverCategory[] {
  const categories: DriverCategory[] = [];
  const lower = description.toLowerCase();
  const evidenceText = evidence.join(' ').toLowerCase();

  // Only assign categories when there is source evidence beyond the
  // change description itself
  if (evidence.length <= 1) return categories;

  const politicalKeywords = ['government', 'constitution', 'parliament', 'monarchy', 'republic', 'administration', 'diplomatic', 'treaty', 'alliance', 'sovereignty'];
  const strategicKeywords = ['security', 'defense', 'military', 'threat', 'invasion', 'border', 'strategic', 'fortification'];
  const economicKeywords = ['trade', 'economy', 'tax', 'commerce', 'currency', 'market', 'resource', 'revenue', 'debt'];
  const socialKeywords = ['social', 'class', 'population', 'demographic', 'migration', 'reform', 'civil', 'peasant'];
  const religiousKeywords = ['religion', 'church', 'pope', 'bishop', 'catholic', 'protestant', 'islam', 'holy'];
  const dynasticKeywords = ['dynasty', 'succession', 'royal', 'marriage', 'heir', 'throne', 'monarch', 'king', 'emperor', 'queen'];
  const colonialKeywords = ['colony', 'colonial', 'empire', 'imperial', 'overseas', 'settlement', 'colonization'];
  const institutionalKeywords = ['institution', 'bureau', 'ministry', 'court', 'legal', 'law', 'judicial', 'bureaucracy'];

  if (politicalKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('POLITICAL');
  }
  if (strategicKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('STRATEGIC_SECURITY');
  }
  if (economicKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('ECONOMIC');
  }
  if (socialKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('SOCIAL');
  }
  if (religiousKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('RELIGIOUS');
  }
  if (dynasticKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('DYNASTIC');
  }
  if (colonialKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('COLONIAL');
  }
  if (institutionalKeywords.some((kw) => lower.includes(kw) || evidenceText.includes(kw))) {
    categories.push('INSTITUTIONAL');
  }

  // Only add OTHER if no other category matched AND there is evidence
  if (categories.length === 0 && evidence.length > 1) {
    categories.push('OTHER');
  }

  return categories;
}

// ---------------------------------------------------------------------------
// Driver research task builder
// ---------------------------------------------------------------------------

export interface CauseWithEvidence {
  causeId: string;
  description: string;
  evidence: string[];
}

/**
 * Build driver research tasks from cause records.
 */
export function buildDriverTasks(
  causes: CauseWithEvidence[],
): DriverResearchTask[] {
  const tasks: DriverResearchTask[] = [];

  for (const cause of causes) {
    const categories = classifyDriverCategories(
      cause.description,
      cause.evidence,
    );

    for (const category of categories) {
      tasks.push({
        causeId: cause.causeId,
        driverCategory: category,
        evidenceBundle: cause.evidence,
        researchStatus: 'NOT_RESEARCHED',
      });
    }
  }

  return tasks;
}

// ---------------------------------------------------------------------------
// Driver research status management
// ---------------------------------------------------------------------------

/**
 * Update a driver research task status.
 */
export function updateDriverStatus(
  task: DriverResearchTask,
  status: ResearchStatus,
): DriverResearchTask {
  return { ...task, researchStatus: status };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
15a_research_drivers.ts — Research Drivers (No.15a)

Prepare driver-research tasks across multiple driver categories.
Does not infer motive from expansion/war/contraction alone.

Usage (future):
  npx tsx scripts/history-pipeline/15a_research_drivers.ts \\
    --causes data/cause-research/tasks.json [--output <path>]

Options:
  --causes <path>  Cause research tasks JSON
  --output <path>  Output path (default: data/driver-research.json)
  --help           Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute.
`);
}

if (process.argv.includes('--help') || process.argv.length < 3) {
  showHelp();
}
