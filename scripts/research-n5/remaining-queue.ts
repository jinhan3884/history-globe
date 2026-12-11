/**
 * WO-N5-R2 — remaining-queue enumeration.
 * Mirrors scripts/research-n5/status.ts stage logic exactly, but emits IDs.
 * Usage: npx tsx scripts/research-n5/remaining-queue.ts
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ET_DIR = 'data/research/entity-time';
const SOURCES_DIR = 'data/research/n5/sources';
const OUT = 'reports/wo-n5-r2/remaining-queue.json';

interface ContextFile {
  narrative_text?: string | null;
  verification_passed?: boolean;
  source_coverage?: Array<{ stream: string; disposition: string }>;
}
interface RegistryRow { entityId: string; matchStatus?: string }

const registry = JSON.parse(readFileSync('data/entities.json', 'utf8')) as { entities: RegistryRow[] };
const matchStatus = new Map(registry.entities.map((e) => [e.entityId, e.matchStatus ?? 'unmatched']));

const corpusEntityIds = new Set(
  existsSync(SOURCES_DIR)
    ? readdirSync(SOURCES_DIR).filter((f) => f.endsWith('.json')).map((f) => `ha:polity:${f.replace(/\.json$/, '')}`)
    : [],
);

const chunksRoot = 'scripts/research-n5/chunks';
const chunkDirs = new Set(existsSync(chunksRoot) ? readdirSync(chunksRoot) : []);

function safeChunkName(contextId: string): string {
  return contextId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

const rootIndex = JSON.parse(readFileSync(join(ET_DIR, 'index.json'), 'utf8')) as {
  entities: Array<{ entity_id: string; slug: string; contexts: Array<{ context_id: string; file: string }> }>;
};

const ctx: Record<string, string[]> = {
  APPROVED_DEPLOYED: [],
  AUTHORING_IN_PROGRESS: [],
  AUTHORING_PENDING: [],
  MAPPING_REVIEW_REQUIRED: [],
  SOURCE_RETRIEVAL_PENDING: [],
};

for (const entity of rootIndex.entities) {
  const entityId = entity.entity_id;
  const hasCorpus = corpusEntityIds.has(entityId);
  const confirmed = matchStatus.get(entityId) === 'confirmed';
  for (const row of entity.contexts) {
    const path = join(ET_DIR, entity.slug, row.file);
    if (!existsSync(path)) continue;
    const c = JSON.parse(readFileSync(path, 'utf8')) as ContextFile;
    let stage: string;
    if (c.narrative_text && c.verification_passed === true) stage = 'APPROVED_DEPLOYED';
    else if (chunkDirs.has(safeChunkName(row.context_id))) stage = 'AUTHORING_IN_PROGRESS';
    else if (hasCorpus && !confirmed) stage = 'MAPPING_REVIEW_REQUIRED';
    else if (hasCorpus) stage = 'AUTHORING_PENDING';
    else {
      const n3OrKgOnly = (c.source_coverage ?? []).some(
        (s) => s.stream !== 'KG' && (s.disposition === 'USED' || s.disposition === 'INSPECTED_NO_RELEVANT_FACTS'),
      );
      stage = n3OrKgOnly ? 'AUTHORING_PENDING' : 'SOURCE_RETRIEVAL_PENDING';
    }
    ctx[stage]!.push(row.context_id);
  }
}

const retrievalPendingEntities = rootIndex.entities
  .map((e) => e.entity_id)
  .filter((id) => !corpusEntityIds.has(id));
const mappingReviewEntities = [...corpusEntityIds].filter((id) => matchStatus.get(id) !== 'confirmed');

const out = {
  generatedAt: new Date().toISOString(),
  entityRetrievalPending: { count: retrievalPendingEntities.length, ids: retrievalPendingEntities },
  entityMappingReview: { count: mappingReviewEntities.length, ids: mappingReviewEntities },
  contextQueues: Object.fromEntries(Object.entries(ctx).map(([k, v]) => [k, { count: v.length, ids: v }])),
};
writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(
  `entities retrieval-pending=${retrievalPendingEntities.length} mapping-review=${mappingReviewEntities.length} | contexts ` +
    Object.entries(ctx).map(([k, v]) => `${k}=${v.length}`).join(' '),
);
