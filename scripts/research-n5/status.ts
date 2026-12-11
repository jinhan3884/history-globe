/**
 * WO-N5-R1 §3/§11 — full-queue stage accounting.
 *
 * Produces a mutually exclusive stage count over the entire Entity–Time
 * inventory, verifies context-ID uniqueness (0 missing / 0 duplicates), and
 * reports per-entity corpus retrieval status. Output: console summary +
 * reports/wo-n5-resume/queue-status.json.
 *
 * Stages (context level, mutually exclusive, first match wins):
 *   APPROVED_DEPLOYED     — verification_passed narrative present in runtime index
 *   AUTHORING_IN_PROGRESS — chunk prompt/drafts exist but not sealed
 *   AUTHORING_PENDING     — union pack ready (or packable), no narrative
 *   MAPPING_REVIEW_REQUIRED — corpus exists but entity mapping not CONFIRMED
 *   SOURCE_RETRIEVAL_PENDING — no corpus, no N3 case (external sources untried)
 *
 * Usage: npx tsx scripts/research-n5/status.ts
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ET_DIR = 'data/research/entity-time';
const SOURCES_DIR = 'data/research/n5/sources';

interface ContextFile {
  context_id: string;
  entity_id: string;
  interval: { from: number; to: number };
  narrative_text?: string | null;
  verification_passed?: boolean;
  source_coverage?: Array<{ stream: string; disposition: string; reason: string | null }>;
}

interface RegistryRow { entityId: string; matchStatus?: string }

const registry = JSON.parse(readFileSync('data/entities.json', 'utf8')) as { entities: RegistryRow[] };
const matchStatus = new Map(registry.entities.map((e) => [e.entityId, e.matchStatus ?? 'unmatched']));

const corpusSlugs = new Set(
  existsSync(SOURCES_DIR) ? readdirSync(SOURCES_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')) : [],
);
const corpusEntityIds = new Set<string>();
for (const slug of corpusSlugs) corpusEntityIds.add(`ha:polity:${slug}`);

const chunksRoot = 'scripts/research-n5/chunks';
const chunkDirs = new Set(existsSync(chunksRoot) ? readdirSync(chunksRoot) : []);

const stageCounts: Record<string, number> = {
  APPROVED_DEPLOYED: 0,
  AUTHORING_IN_PROGRESS: 0,
  AUTHORING_PENDING: 0,
  MAPPING_REVIEW_REQUIRED: 0,
  SOURCE_RETRIEVAL_PENDING: 0,
};
const entityCounts = { corpusComplete: 0, mappingReviewRequired: 0, retrievalPending: 0 };
const duplicateIds: string[] = [];
const missingFiles: string[] = [];
let total = 0;
const perEntity: Array<{ entityId: string; stage: string; contexts: number }> = [];

const rootIndex = JSON.parse(readFileSync(join(ET_DIR, 'index.json'), 'utf8')) as {
  entities: Array<{ entity_id: string; slug: string; contexts: Array<{ context_id: string; file: string }> }>;
};
const seenIds = new Set<string>();

for (const entity of rootIndex.entities) {
  const entityId = entity.entity_id;
  const hasCorpus = corpusEntityIds.has(entityId);
  const confirmed = matchStatus.get(entityId) === 'confirmed';
  const entityStages = new Map<string, number>();
  for (const row of entity.contexts) {
    total += 1;
    if (seenIds.has(row.context_id)) duplicateIds.push(row.context_id);
    seenIds.add(row.context_id);
    const path = join(ET_DIR, entity.slug, row.file);
    if (!existsSync(path)) {
      missingFiles.push(row.context_id);
      continue;
    }
    const ctx = JSON.parse(readFileSync(path, 'utf8')) as ContextFile;
    let stage: string;
    if (ctx.narrative_text && ctx.verification_passed === true) {
      stage = 'APPROVED_DEPLOYED';
    } else if (chunkDirs.has(safeChunkName(row.context_id))) {
      stage = 'AUTHORING_IN_PROGRESS';
    } else if (hasCorpus && !confirmed) {
      stage = 'MAPPING_REVIEW_REQUIRED';
    } else if (hasCorpus) {
      stage = 'AUTHORING_PENDING';
    } else {
      const n3OrKgOnly = (ctx.source_coverage ?? []).some(
        (s) => s.stream !== 'KG' && (s.disposition === 'USED' || s.disposition === 'INSPECTED_NO_RELEVANT_FACTS'),
      );
      stage = n3OrKgOnly ? 'AUTHORING_PENDING' : 'SOURCE_RETRIEVAL_PENDING';
    }

    stageCounts[stage]! += 1;
    entityStages.set(stage, (entityStages.get(stage) ?? 0) + 1);
  }
  // Entity-level status: worst pending stage dominates.
  const stages = [...entityStages.keys()];
  const entityStage =
    stages.length === 0
      ? 'EMPTY'
      : stages.every((s) => s === 'APPROVED_DEPLOYED')
        ? 'COMPLETE'
        : stages.includes('MAPPING_REVIEW_REQUIRED')
          ? 'MAPPING_REVIEW_REQUIRED'
          : stages.includes('SOURCE_RETRIEVAL_PENDING')
            ? 'RETRIEVAL_PENDING'
            : 'AUTHORING_PENDING';
  perEntity.push({ entityId, stage: entityStage, contexts: entity.contexts.length });
  if (entityStage === 'COMPLETE') entityCounts.corpusComplete += 1;
  else if (entityStage === 'MAPPING_REVIEW_REQUIRED') entityCounts.mappingReviewRequired += 1;
  else if (entityStage === 'RETRIEVAL_PENDING') entityCounts.retrievalPending += 1;
}

const accounted = stageCounts.APPROVED_DEPLOYED + stageCounts.AUTHORING_IN_PROGRESS + stageCounts.AUTHORING_PENDING + stageCounts.MAPPING_REVIEW_REQUIRED + stageCounts.SOURCE_RETRIEVAL_PENDING + missingFiles.length;

/** Chunk dirs use the filename-safe projection of the context id. */
function safeChunkName(contextId: string): string {
  return contextId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

const summary = {
  generatedAt: new Date().toISOString(),
  contexts: {
    total,
    accounted,
    missingFiles: missingFiles.length,
    duplicateIds: duplicateIds.length,
    stages: stageCounts,
  },
  entities: {
    total: rootIndex.entities.length,
    ...entityCounts,
    retrievalInFlight: 'supervised process n5-retrieval',
  },
  missingFileIds: missingFiles,
  duplicateContextIds: duplicateIds,
};
ensureReportsDir();
writeFileSync('reports/wo-n5-resume/queue-status.json', JSON.stringify(summary, null, 1) + '\n');
for (const [k, v] of Object.entries(stageCounts)) console.log(`  ${k}: ${v}`);
console.log(`  total: ${total}, accounted: ${accounted}, missingFiles: ${missingFiles.length}, duplicateIds: ${duplicateIds.length}`);
console.log('ENTITIES:');
console.log(`  COMPLETE (all contexts approved): ${entityCounts.corpusComplete}`);
console.log(`  MAPPING_REVIEW_REQUIRED: ${entityCounts.mappingReviewRequired}`);
console.log(`  RETRIEVAL_PENDING: ${entityCounts.retrievalPending}`);
console.log(`  AUTHORING_PENDING: ${rootIndex.entities.length - entityCounts.corpusComplete - entityCounts.mappingReviewRequired - entityCounts.retrievalPending}`);

function ensureReportsDir(): void {
  mkdirSync('reports/wo-n5-resume', { recursive: true });
}
