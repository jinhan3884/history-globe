/**
 * Project Alexandria — No.20 QA Historical Pipeline
 *
 * QA definitions for future execution.
 *
 * Required fixture/scenario support:
 *   - UK 1914
 *   - France 1945
 *   - Spain 1938
 *   - Spain 1920
 *   - Hungary 1750 / 1700–1800
 *   - Namibia 1945
 *   - Ottoman Empire 1700
 *   - no-K2-change case
 *   - Wikipedia-only fact
 *   - Wikidata-only fact
 *   - OHM-only fact
 *   - KG-only fact
 *   - dataset boundary case
 *
 * Do NOT execute QA in this WO.
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/20_qa_historical_pipeline.ts
 *     [--run <scenario>] [--list] [--help]
 *
 * This WO authors the script only. Do NOT execute QA.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// ---------------------------------------------------------------------------
// Scenario definitions
// ---------------------------------------------------------------------------

export interface QaScenario {
  id: string;
  name: string;
  description: string;
  entityIds: string[];
  year: number | null;
  interval: { start: number; end: number } | null;
  expectedCoverage: string[];
  checkNarrative: boolean;
  checkData: boolean;
  checkSources: boolean;
  expectedMinFacts: number;
  expectedChanges: number;
}

export const QA_SCENARIOS: QaScenario[] = [
  // Core HA scenarios (from WO-SCRIPT-01 §20)
  {
    id: 'uk-1914',
    name: 'UK 1914',
    description: 'United Kingdom at the outbreak of WWI',
    entityIds: ['ha:polity:united_kingdom', 'ha:polity:uk', 'ha:polity:great_britain'],
    year: 1914,
    interval: null,
    expectedCoverage: ['wikipedia', 'wikidata', 'ha_kg'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 5,
    expectedChanges: 0,
  },
  {
    id: 'france-1945',
    name: 'France 1945',
    description: 'France at the end of WWII — liberation, transition to Fourth Republic',
    entityIds: ['ha:polity:france'],
    year: 1945,
    interval: null,
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 5,
    expectedChanges: 1,
  },
  {
    id: 'spain-1938',
    name: 'Spain 1938',
    description: 'Spain during the Spanish Civil War — Republican vs Nationalist split',
    entityIds: ['ha:polity:spain'],
    year: 1938,
    interval: null,
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 5,
    expectedChanges: 1,
  },
  {
    id: 'spain-1920',
    name: 'Spain 1920',
    description: 'Spain pre-civil war — Restoration era',
    entityIds: ['ha:polity:spain'],
    year: 1920,
    interval: null,
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 3,
    expectedChanges: 0,
  },
  {
    id: 'hungary-1750',
    name: 'Hungary 1750 (1700–1800)',
    description: 'Hungary within the Habsburg monarchy — mid-18th century',
    entityIds: ['ha:polity:hungary'],
    year: 1750,
    interval: { start: 1700, end: 1800 },
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 3,
    expectedChanges: 0,
  },
  {
    id: 'namibia-1945',
    name: 'Namibia 1945',
    description: 'Namibia (South West Africa) under South African administration post-WWII',
    entityIds: ['ha:polity:namibia', 'ha:polity:south_west_africa'],
    year: 1945,
    interval: null,
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 2,
    expectedChanges: 0,
  },
  {
    id: 'ottoman-1700',
    name: 'Ottoman Empire 1700',
    description: 'Ottoman Empire at the turn of the 18th century',
    entityIds: ['ha:polity:ottoman_empire'],
    year: 1700,
    interval: null,
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 5,
    expectedChanges: 0,
  },

  // Edge cases
  {
    id: 'no-k2-change',
    name: 'No-K2-Change Case',
    description: 'Entity with no K2 territorial changes in consecutive intervals',
    entityIds: [], // Flexible: any entity with stable boundaries
    year: null,
    interval: { start: 1900, end: 1910 },
    expectedCoverage: ['ha_kg'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 0,
    expectedChanges: 0,
  },
  {
    id: 'wikipedia-only-fact',
    name: 'Wikipedia-Only Fact',
    description: 'Fact present only in Wikipedia (no Wikidata/OHM/KG equivalent)',
    entityIds: ['ha:polity:united_kingdom'],
    year: 1707,
    interval: null,
    expectedCoverage: ['wikipedia'],
    checkNarrative: true,
    checkData: false,
    checkSources: false,
    expectedMinFacts: 1,
    expectedChanges: 0,
  },
  {
    id: 'wikidata-only-fact',
    name: 'Wikidata-Only Fact',
    description: 'Fact present only in Wikidata (no Wikipedia/OHM equivalent)',
    entityIds: ['ha:polity:france'],
    year: 1958,
    interval: null,
    expectedCoverage: ['wikidata'],
    checkNarrative: true,
    checkData: false,
    checkSources: false,
    expectedMinFacts: 1,
    expectedChanges: 0,
  },
  {
    id: 'dataset-boundary',
    name: 'Dataset Boundary Case',
    description: 'Entity at the earliest or latest dataset time slice',
    entityIds: ['ha:polity:egypt'],
    year: null,
    interval: null, // Will use first/last available interval
    expectedCoverage: ['wikipedia', 'wikidata'],
    checkNarrative: true,
    checkData: true,
    checkSources: true,
    expectedMinFacts: 0,
    expectedChanges: 0,
  },
];

// ---------------------------------------------------------------------------
// QA runner (future execution)
// ---------------------------------------------------------------------------

export interface QaResult {
  scenarioId: string;
  passed: boolean;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

export type QaReporter = (result: QaResult) => void;

/**
 * Run a single QA scenario.
 * Do NOT execute QA in this WO.
 */
export async function runScenario(
  scenario: QaScenario,
  _reporter?: QaReporter,
): Promise<QaResult> {
  const checks: QaResult['checks'] = [];

  // Entity resolution check
  checks.push({
    name: 'entity-resolved',
    passed: false,
    detail: 'Entity resolution not executed in this WO',
  });

  // Temporal assignment check
  checks.push({
    name: 'temporal-assignment',
    passed: false,
    detail: 'Temporal assignment not executed in this WO',
  });

  // Narrative existence check
  if (scenario.checkNarrative) {
    checks.push({
      name: 'narrative-exists',
      passed: false,
      detail: 'Narrative checking not executed in this WO',
    });
  }

  return {
    scenarioId: scenario.id,
    passed: checks.every((c) => c.passed),
    checks,
  };
}

/**
 * List all available QA scenarios.
 */
export function listScenarios(): void {
  console.log('Historical Pipeline QA Scenarios:');
  console.log('==================================');
  for (const scenario of QA_SCENARIOS) {
    console.log(`\n[${scenario.id}] ${scenario.name}`);
    console.log(`  ${scenario.description}`);
    console.log(`  Entities: ${scenario.entityIds.join(', ') || '(dynamic)'}`);
    if (scenario.year) console.log(`  Year: ${scenario.year}`);
    if (scenario.interval)
      console.log(`  Interval: ${scenario.interval.start}–${scenario.interval.end}`);
    console.log(`  Checks: ${[
      scenario.checkNarrative ? 'narrative' : '',
      scenario.checkData ? 'data' : '',
      scenario.checkSources ? 'sources' : '',
    ].filter(Boolean).join(', ')}`);
  }
  console.log(`\nTotal: ${QA_SCENARIOS.length} scenarios`);
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
20_qa_historical_pipeline.ts — QA Historical Pipeline (No.20)

QA definitions for future execution. Do NOT execute QA in this WO.

Usage (future):
  npx tsx scripts/history-pipeline/20_qa_historical_pipeline.ts \\
    --run <scenario-id> [--all]

  npx tsx scripts/history-pipeline/20_qa_historical_pipeline.ts --list

Scenarios:
${QA_SCENARIOS.map((s) => `  ${s.id}: ${s.name}`).join('\n')}

Options:
  --list           List all QA scenarios
  --run <id>       Run a specific scenario
  --all            Run all scenarios
  --help           Show this help

This script is authored in WO-SCRIPT-01. Do NOT execute QA.
`);
}

const flag = process.argv[2] ?? '--help';
if (flag === '--list') listScenarios();
else if (flag === '--help') showHelp();