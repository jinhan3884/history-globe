/**
 * WO-N4 — builds union authoring packs from the Entity–Time contexts and
 * verifies authored narratives.
 *
 * build:   npx tsx scripts/research-n4/union-authoring.ts build [--limit N]
 *          → data/research/entity-time/packs/<safe context_id>.json
 * verify:  npx tsx scripts/research-n4/union-authoring.ts verify
 *          → re-runs verifyDraft over data/research/authored-n4/*, updates
 *            context JSONs (narrative_text/headline/verification), prints tally
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildAuthorPrompt, verifyDraft } from '../../src/research/prompt';
import type { EvidencePack } from '../../src/research/workspace';

const ET_DIR = 'data/research/entity-time';
const PACKS_DIR = 'data/research/entity-time/packs';
const AUTHORED_DIR = 'data/research/authored-n4';
const LABELS_PATH = 'data/research/n5/labels.json';

/** WO-N5 §3 — statement values are only consumable with resolved labels. */
function loadLabels(): Record<string, string> {
  if (!existsSync(LABELS_PATH)) return {};
  try {
    return JSON.parse(readFileSync(LABELS_PATH, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

function withLabels(text: string, labels: Record<string, string>): string {
  return text.replace(/Q\d+/g, (qid) => {
    const label = labels[qid];
    return label ? `${label} (${qid})` : qid;
  });
}

function safe(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

interface ContextFile {
  context_id: string;
  entity_id: string;
  entity_name: string;
  interval: { from: number; to: number };
  classification: string;
  change_ids: string[];
  kg: {
    spatialStates: Array<{ id: string; year: number; areaKm2?: number | null }>;
    changes: Array<{
      change_id: string;
      changeType: string;
      areaAddedKm2?: number;
      areaLostKm2?: number;
      netAreaChangeKm2?: number;
    }>;
    events: Array<{ id: string; label: string; eventType: string; startTime?: number }>;
    relationships: Array<Record<string, unknown>>;
    patterns: Array<{ id: string; summary?: string }>;
    historicalStatusLine: string | null;
  };
  wikipedia: Array<{
    section_title: string;
    anchor: string;
    text: string;
    source_url: string;
  }>;
  wikidata: Array<{
    predicate: string;
    value: string;
    qualifiers: string[];
    references: number;
  }>;
  narrative_text?: string | null;
  narrative_headline?: string | null;
  verification_passed?: boolean;
  verification_problems?: string[];
  source_coverage?: Array<{ stream: string; disposition: string; reason: string | null }>;
}

function toPack(context: ContextFile): EvidencePack {
  const ownedChanges = context.kg.changes;
  const added = ownedChanges.reduce((acc, c) => acc + (c.areaAddedKm2 ?? 0), 0);
  const lost = ownedChanges.reduce((acc, c) => acc + (c.areaLostKm2 ?? 0), 0);
  const net = ownedChanges.reduce((acc, c) => acc + (c.netAreaChangeKm2 ?? 0), 0);
  const labels = loadLabels();
  return {
    case_id: context.context_id,
    entityName: context.entity_name,
    interval: { from: context.interval.from, to: context.interval.to },
    classification:
      context.classification === 'DATASET_BOUNDARY'
        ? 'DATASET_BOUNDARY'
        : 'HISTORICAL_TRANSITION',
    changeSummary: {
      changeType:
        ownedChanges.length > 1
          ? `${ownedChanges.length} recorded changes`
          : (ownedChanges[0]?.changeType ?? 'NO_INDEXED_CHANGE'),
      areaBeforeKm2: context.kg.spatialStates[0]?.areaKm2 ?? null,
      areaAfterKm2:
        context.kg.spatialStates[context.kg.spatialStates.length - 1]?.areaKm2 ?? null,
      areaAddedKm2: added,
      areaLostKm2: lost,
      netAreaChangeKm2: net,
      regionLabel: null,
    },
    historicalStatusLine: context.kg.historicalStatusLine,
    // WO-N5 §8.1: no top-k pruning — every context evidence item is included.
    passages: context.wikipedia.map((p, index) => ({
      passage_id: `P${index + 1}`,
      section_title: p.section_title,
      section_anchor: p.anchor,
      text: p.text,
      source_url: p.source_url,
    })),
    statements: context.wikidata.map((s, index) => ({
      fact_id: `S${index + 1}`,
      predicate: s.predicate,
      value: withLabels(s.value, labels),
      qualifiers: (s.qualifiers ?? []).map((q) => withLabels(q, labels)),
      references: s.references,
      source_url: null,
    })),
    priorCause: null,
  };
}

function build(limit: number, filterIds: Set<string> | null, force: boolean): void {
  let built = 0;
  for (const entityDir of readdirSync(ET_DIR)) {
    const fullPath = join(ET_DIR, entityDir);
    if (!existsSync(join(fullPath, 'index.json'))) continue;
    const index = JSON.parse(readFileSync(join(fullPath, 'index.json'), 'utf8')) as {
      contexts: Array<{ context_id: string; from: number; to: number }>;
    };
    for (const summary of index.contexts) {
      if (built >= limit) return;
      if (filterIds && !filterIds.has(summary.context_id)) continue;
      const contextFile = join(
        fullPath,
        `ctx_${safe(summary.context_id.replace(/^ctx:/, ''))}.json`,
      );
      const context = JSON.parse(readFileSync(contextFile, 'utf8')) as ContextFile;
      if (context.narrative_text && !force) continue;
      // WO-N5-R1 §5: never author from a quarantined (non-CONFIRMED) mapping.
      const quarantined = (context.source_coverage ?? []).some(
        (s) => s.disposition === 'AMBIGUOUS_MAPPING',
      );
      if (quarantined) continue;
      // WO-N5-R1 §4: external sources not yet attempted → authoring waits;
      // a KG-only pack would silently bake in "KG-only" as the union.
      const wikiDisposition = (context.source_coverage ?? []).find(
        (s) => s.stream === 'WIKIPEDIA',
      )?.disposition;
      if (wikiDisposition === 'NOT_ATTEMPTED') continue;
      const pack = toPack(context);
      writeFileSync(
        join(PACKS_DIR, `${safe(context.context_id)}.json`),
        JSON.stringify(pack, null, 2),
      );
      built += 1;
    }
  }
  console.log(`union packs built: ${built}`);
}

function verify(): void {
  let pass = 0;
  let fail = 0;
  for (const entityDir of readdirSync(ET_DIR)) {
    const fullPath = join(ET_DIR, entityDir);
    if (!existsSync(join(fullPath, 'index.json'))) continue;
    for (const packFile of readdirSync(PACKS_DIR)) {
      const packPath = join(PACKS_DIR, packFile);
      const authoredPath = join(AUTHORED_DIR, packFile);
      if (!existsSync(authoredPath)) continue;
      const pack = JSON.parse(readFileSync(packPath, 'utf8')) as EvidencePack;
      const authored = JSON.parse(readFileSync(authoredPath, 'utf8')) as {
        case_id: string;
        draft: string;
        model: string;
        headline?: string;
      };
      if (safe(authored.case_id) !== packFile.replace('.json', '')) continue;
      const verification = verifyDraft(pack, authored.draft);
      if (verification.passed) pass += 1;
      else fail += 1;
      // Write the verification result back into the context JSON.
      const contextFile = join(
        ET_DIR,
        entityDir,
        `ctx_${safe(authored.case_id.replace(/^ctx:/, ''))}.json`,
      );
      if (!existsSync(contextFile)) continue;
      const context = JSON.parse(readFileSync(contextFile, 'utf8')) as ContextFile;
      context.narrative_text = authored.draft;
      context.narrative_headline = authored.headline ?? null;
      context.verification_passed = verification.passed;
      context.verification_problems = verification.problems;
      writeFileSync(contextFile, JSON.stringify(context, null, 2));
    }
  }
  console.log(`verify: pass ${pass}, fail ${fail}`);
}

const mode = process.argv[2] ?? 'build';
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg >= 0 ? Number(process.argv[limitArg + 1]) : Number.MAX_SAFE_INTEGER;
const contextArg = process.argv.indexOf('--context');
const filterIds = contextArg >= 0 ? new Set((process.argv[contextArg + 1] ?? '').split(',')) : null;
const force = process.argv.includes('--force');
if (mode === 'build') build(limit, filterIds, force);
else if (mode === 'verify') verify();
