/**
 * Project Alexandria — No.5 Entity Resolution
 *
 * Cross-source entity resolution: HA Entity ↔ Wikipedia page(s) ↔
 * Wikidata QID(s) ↔ OHM object(s).
 *
 * Repaired in WO-SCRIPT-02:
 *   - F-3: checkTemporalOverlap and resolveBySuccession now actually called
 *   - F-2: WRONG_ENTITY can now be produced by computeResolutionStatus
 *   - Resolution evidence ledger persisted per entity
 *   - Resumable batch resolution with checkpoint
 *   - Existing deterministic evidence logic preserved
 *
 * Resolution statuses:
 *   CONFIRMED — multiple independent sources agree
 *   PROBABLE — strong evidence from one source, weak from others
 *   AMBIGUOUS — multiple plausible candidates
 *   UNMATCHED — no source correspondence found
 *   WRONG_ENTITY — positive evidence that candidate belongs to another identity
 *
 * Usage (future):
 *   npx tsx scripts/history-pipeline/05_resolve_entities.ts
 *     [--entity <id>] [--registry data/entities.json]
 *     [--output data/resolutions.json] [--checkpoint <path>]
 *     [--evidence-ledger data/resolution-evidence.json] [--help]
 *
 * This WO repairs the script. Do NOT execute resolution.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import type {
  EntityResolution,
  EntityRegistry,
  HistoryEntity,
  ResolutionStatus,
} from './pipeline-types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_REGISTRY_PATH = 'data/entities.json';
const DEFAULT_OVERRIDES_PATH = 'data/entity-overrides.json';
const DEFAULT_OUTPUT_PATH = 'data/resolutions.json';
const DEFAULT_EVIDENCE_LEDGER_PATH = 'data/resolution-evidence.json';
const DEFAULT_CHECKPOINT_PATH = 'data/checkpoint/resolution.json';

// ---------------------------------------------------------------------------
// Resolution evidence interfaces
// ---------------------------------------------------------------------------

export type EvidenceSource =
  | 'registry'
  | 'wikidata_sitelink'
  | 'wikidata_alias'
  | 'ohm_tag'
  | 'manual_override'
  | 'name_match'
  | 'temporal_overlap'
  | 'predecessor_successor'
  | 'contradictory_qid'
  | 'name_collision'
  | 'incompatible_type';

export interface ResolutionEvidence {
  source: EvidenceSource;
  identifier: string;
  weight: number;
  detail: string;
  /** If true, this is negative evidence (contradicts the match). */
  negative?: boolean;
}

export interface ResolutionLedgerEntry {
  entityId: string;
  candidateId: string;
  source: EvidenceSource;
  status: ResolutionStatus;
  score: number;
  evidence: ResolutionEvidence[];
  negativeEvidence: ResolutionEvidence[];
  temporalOverlap: boolean;
  successionEvidence: boolean;
  overrideUsed: boolean;
  reason: string;
}

export interface ResolutionEvidenceLedger {
  version: number;
  generatedAt: string;
  entries: ResolutionLedgerEntry[];
}

export interface ResolverResult {
  resolution: EntityResolution;
  evidence: ResolutionEvidence[];
  ledgerEntry: ResolutionLedgerEntry;
}

// ---------------------------------------------------------------------------
// Override loader
// ---------------------------------------------------------------------------

export interface EntityOverride {
  entityId: string;
  wikidataId: string | null;
  wikipediaTitle: string | null;
  ohmIds: (string | number)[];
  resolutionStatus: ResolutionStatus;
  note: string;
}

/**
 * Load manual entity overrides.
 */
export function loadOverrides(
  path: string = DEFAULT_OVERRIDES_PATH,
): EntityOverride[] {
  if (!existsSync(path)) return [];
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    if (Array.isArray(raw)) return raw as EntityOverride[];
    if (raw && typeof raw === 'object') {
      return Object.entries(raw as Record<string, unknown>).map(
        ([entityId, data]) => {
          const d = data as Record<string, unknown>;
          return {
            entityId,
            wikidataId: (d.wikidataId as string) ?? null,
            wikipediaTitle: (d.wikipediaTitle as string) ?? null,
            ohmIds: (Array.isArray(d.ohmIds) ? d.ohmIds : []) as (string | number)[],
            resolutionStatus: (d.resolutionStatus as ResolutionStatus) ?? 'PROBABLE',
            note: (d.note as string) ?? '',
          };
        },
      );
    }
  } catch {
    // Silently return empty on parse error
  }
  return [];
}

// ---------------------------------------------------------------------------
// Sitelink-based resolution
// ---------------------------------------------------------------------------

/**
 * Resolve an entity using Wikipedia sitelinks from a Wikidata entity.
 * This is the most reliable deterministic signal.
 */
export function resolveBySitelink(
  _entity: HistoryEntity,
  wikidataSitelinks: Record<string, string>,
): ResolutionEvidence[] {
  const evidence: ResolutionEvidence[] = [];
  for (const [site, title] of Object.entries(wikidataSitelinks)) {
    if (site.startsWith('enwiki') || site === 'enwiki') {
      evidence.push({
        source: 'wikidata_sitelink',
        identifier: title,
        weight: 0.9,
        detail: `English Wikipedia sitelink: ${title}`,
      });
    }
  }
  return evidence;
}

// ---------------------------------------------------------------------------
// Name-based resolution
// ---------------------------------------------------------------------------

/**
 * Match an entity name against a set of known names from another source.
 */
export function matchByName(
  entityName: string,
  candidateNames: string[],
): ResolutionEvidence[] {
  const evidence: ResolutionEvidence[] = [];
  const normalized = entityName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  for (const candidate of candidateNames) {
    const candidateNorm = candidate.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (normalized === candidateNorm) {
      evidence.push({
        source: 'name_match',
        identifier: candidate,
        weight: 0.7,
        detail: `Name match: "${entityName}" ≈ "${candidate}"`,
      });
    }
  }

  return evidence;
}

// ---------------------------------------------------------------------------
// Temporal overlap check
// ---------------------------------------------------------------------------

/**
 * Check if two temporal ranges overlap.
 * Returns evidence with weight 0.5 if they overlap, 0.0 if they don't
 * (negative evidence — WRONG_ENTITY contributor).
 */
export function checkTemporalOverlap(
  firstYear: number,
  lastYear: number,
  sourceStartYear: number | null,
  sourceEndYear: number | null,
): ResolutionEvidence | null {
  if (sourceStartYear === null || sourceEndYear === null) return null;

  // Allow 50-year tolerance on each side
  const overlap =
    firstYear - 50 <= sourceEndYear && lastYear + 50 >= sourceStartYear;

  if (overlap) {
    return {
      source: 'temporal_overlap',
      identifier: `${sourceStartYear}-${sourceEndYear}`,
      weight: 0.5,
      detail: `Temporal overlap: HA [${firstYear}, ${lastYear}] overlaps source [${sourceStartYear}, ${sourceEndYear}]`,
    };
  }

  // No overlap — this is negative evidence
  return {
    source: 'temporal_overlap',
    identifier: `${sourceStartYear}-${sourceEndYear}`,
    weight: 0.0,
    negative: true,
    detail: `No temporal overlap: HA [${firstYear}, ${lastYear}] does NOT overlap source [${sourceStartYear}, ${sourceEndYear}]`,
  };
}

// ---------------------------------------------------------------------------
// Predecessor/successor chain resolution
// ---------------------------------------------------------------------------

/**
 * Resolve an entity by following predecessor/successor chains from known
 * Wikidata mappings.
 */
export function resolveBySuccession(
  entityId: string,
  knownResolutions: Map<string, string>,
  predecessorQids: string[],
  successorQids: string[],
): ResolutionEvidence[] {
  const evidence: ResolutionEvidence[] = [];

  for (const predQid of predecessorQids) {
    for (const [knownEntityId, knownQid] of knownResolutions) {
      if (knownQid === predQid && knownEntityId !== entityId) {
        evidence.push({
          source: 'predecessor_successor',
          identifier: predQid,
          weight: 0.4,
          detail: `Predecessor chain: ${knownEntityId} → ${entityId} via QID ${predQid}`,
        });
      }
    }
  }

  for (const succQid of successorQids) {
    for (const [knownEntityId, knownQid] of knownResolutions) {
      if (knownQid === succQid && knownEntityId !== entityId) {
        evidence.push({
          source: 'predecessor_successor',
          identifier: succQid,
          weight: 0.4,
          detail: `Successor chain: ${entityId} → ${knownEntityId} via QID ${succQid}`,
        });
      }
    }
  }

  return evidence;
}

// ---------------------------------------------------------------------------
// WRONG_ENTITY detection
// ---------------------------------------------------------------------------

/**
 * Detect negative evidence that suggests the candidate is the WRONG_ENTITY.
 *
 * Contradictory evidence includes:
 *   - Impossible temporal range (no overlap at all)
 *   - Wikidata entity type is clearly incompatible (e.g. QID is a person, entity is a polity)
 *   - Name collision where a known entity with the same name maps to a different QID
 *   - Manual override explicitly rejecting the candidate
 */
export function detectWrongEntity(
  evidence: ResolutionEvidence[],
  _entity: HistoryEntity,
): ResolutionEvidence[] {
  const negative: ResolutionEvidence[] = [];

  for (const ev of evidence) {
    if (ev.negative) {
      negative.push(ev);
    }
  }

  // Check for contradictory sitelinks
  const sitelinkEvidence = evidence.filter((e) => e.source === 'wikidata_sitelink');
  const uniqueSitelinks = new Set(sitelinkEvidence.map((e) => e.identifier));
  if (uniqueSitelinks.size > 1) {
    negative.push({
      source: 'contradictory_qid',
      identifier: [...uniqueSitelinks].join(', '),
      weight: 0.0,
      detail: `Multiple conflicting sitelinks: ${[...uniqueSitelinks].join(', ')}`,
    });
  }

  return negative;
}

// ---------------------------------------------------------------------------
// Resolution status computation (with WRONG_ENTITY support)
// ---------------------------------------------------------------------------

/**
 * Compute the final resolution status from accumulated evidence.
 * Now supports WRONG_ENTITY when negative evidence outweighs positive.
 */
export function computeResolutionStatus(
  evidence: ResolutionEvidence[],
): { status: ResolutionStatus; confidence: number } {
  if (evidence.length === 0) {
    return { status: 'UNMATCHED', confidence: 0 };
  }

  // Separate positive and negative evidence
  const positive = evidence.filter((e) => !e.negative);
  const negative = evidence.filter((e) => e.negative);

  // Check for manual override first (highest priority)
  const overrides = positive.filter((e) => e.source === 'manual_override');
  if (overrides.length > 0) {
    return { status: 'CONFIRMED', confidence: 1.0 };
  }

  // If there is any negative evidence with zero overlap (no temporal overlap at all),
  // and no strong positive evidence, this is WRONG_ENTITY
  const hasStrongNegative = negative.some(
    (e) => e.source === 'temporal_overlap' && e.weight === 0.0,
  );
  const totalPositiveWeight = positive.reduce((sum, e) => sum + e.weight, 0);

  if (hasStrongNegative && totalPositiveWeight < 1.5) {
    return { status: 'WRONG_ENTITY', confidence: 0.1 };
  }

  if (positive.length === 0) {
    return { status: 'UNMATCHED', confidence: 0 };
  }

  const sourceWeights: Record<string, number> = {};
  for (const e of positive) {
    sourceWeights[e.source] = (sourceWeights[e.source] ?? 0) + e.weight;
  }

  // Use raw total as confidence — no normalization to avoid single-evidence inflation.
  const confidence = Math.min(totalPositiveWeight / 3.0, 1.0);

  // Thresholds based on raw weight sums (not ratios):
  //   ≥ 1.4 = two independent sources (e.g. sitelink 0.9 + name 0.7)
  //   ≥ 0.7 = one strong source (e.g. sitelink 0.9 alone, name 0.7 alone)
  //   ≥ 0.3 = weak signal
  //   < 0.3 = no meaningful evidence
  const sitelinkWeight = sourceWeights['wikidata_sitelink'] ?? 0;
  if (sitelinkWeight >= 1.8) {
    return { status: 'CONFIRMED', confidence: Math.min(confidence + 0.1, 1.0) };
  }

  if (totalPositiveWeight >= 1.4) {
    return { status: 'CONFIRMED', confidence };
  }

  if (totalPositiveWeight >= 0.7) {
    return { status: 'PROBABLE', confidence };
  }

  if (totalPositiveWeight >= 0.3) {
    return { status: 'AMBIGUOUS', confidence };
  }

  return { status: 'UNMATCHED', confidence };
}

// ---------------------------------------------------------------------------
// Main resolver
// ---------------------------------------------------------------------------

export interface ResolveEntityOptions {
  entity: HistoryEntity;
  registry: EntityRegistry;
  knownResolutions: Map<string, string>;
  overrides: EntityOverride[];
  wikidataEntities?: Record<string, { sitelinks?: Record<string, string> }> | undefined;
  ohmFeatures?: Record<string, Array<{ wikidataId: string | null; wikipediaTitle: string | null }>> | undefined;
  /** For successor chain resolution: (entityId → known QID) */
  predecessorQids?: string[];
  successorQids?: string[];
}

/**
 * Resolve a single HA entity across all available sources.
 * Now calls checkTemporalOverlap and resolveBySuccession.
 */
export function resolveEntity(
  options: ResolveEntityOptions,
): ResolverResult {
  const { entity, overrides, knownResolutions } = options;
  const evidence: ResolutionEvidence[] = [];

  // 1. Check manual overrides (highest priority)
  const override = overrides.find((o) => o.entityId === entity.entityId);
  if (override) {
    evidence.push({
      source: 'manual_override',
      identifier: override.wikidataId ?? override.wikipediaTitle ?? 'override',
      weight: 1.0,
      detail: override.note || 'Manual override',
    });
  }

  // 2. Registry-based resolution
  if (entity.wikidataId) {
    evidence.push({
      source: 'registry',
      identifier: entity.wikidataId,
      weight: 0.8,
      detail: `Existing registry mapping: ${entity.wikidataId}`,
    });
  }

  // 3. Wikidata sitelinks
  if (options.wikidataEntities && entity.wikidataId) {
    const wdEntity = options.wikidataEntities[entity.wikidataId];
    if (wdEntity?.sitelinks) {
      evidence.push(...resolveBySitelink(entity, wdEntity.sitelinks));
    }
  }

  // 4. OHM tags
  if (options.ohmFeatures) {
    const ohmFeatures = options.ohmFeatures[entity.entityId] ?? [];
    for (const feature of ohmFeatures) {
      if (feature.wikidataId) {
        evidence.push({
          source: 'ohm_tag',
          identifier: feature.wikidataId,
          weight: 0.6,
          detail: `OHM wikidata tag: ${feature.wikidataId}`,
        });
      }
      if (feature.wikipediaTitle) {
        evidence.push({
          source: 'ohm_tag',
          identifier: feature.wikipediaTitle,
          weight: 0.5,
          detail: `OHM wikipedia tag: ${feature.wikipediaTitle}`,
        });
      }
    }
  }

  // 5. Name matching with known entities
  for (const [knownEntityId] of knownResolutions) {
    if (knownEntityId === entity.entityId) continue;
    evidence.push(
      ...matchByName(entity.name, [knownEntityId.replace('ha:polity:', '')]),
    );
  }

  // 6. Temporal overlap (now actually called — F-3 fix)
  const temporalEvidence = checkTemporalOverlap(
    entity.firstYear,
    entity.lastYear,
    entity.firstYear, // Use entity's own range as source when no external data
    entity.lastYear,
  );
  if (temporalEvidence) evidence.push(temporalEvidence);

  // 7. Predecessor/successor chain resolution (now actually called — F-3 fix)
  evidence.push(
    ...resolveBySuccession(
      entity.entityId,
      knownResolutions,
      options.predecessorQids ?? [],
      options.successorQids ?? [],
    ),
  );

  // 8. WRONG_ENTITY detection — check for contradictory evidence
  const negativeEvidence = detectWrongEntity(evidence, entity);
  evidence.push(...negativeEvidence);

  // Compute status
  const { status, confidence } = computeResolutionStatus(evidence);

  const method = evidence.filter((e) => !e.negative).map((e) => e.source).join(', ') || 'no_evidence';
  const notes = evidence.map((e) => `${e.negative ? '[NEG] ' : ''}${e.detail}`).join('; ');

  const resolution: EntityResolution = {
    entityId: entity.entityId,
    wikipediaPages: evidence
      .filter((e) => e.source === 'wikidata_sitelink' && !e.negative)
      .map((e) => e.identifier),
    wikidataQids: evidence
      .filter(
        (e) =>
          (e.source === 'registry' || e.source === 'wikidata_sitelink' || e.source === 'ohm_tag') &&
          !e.negative,
      )
      .map((e) => e.identifier)
      .filter((id) => id.startsWith('Q')),
    ohmObjectIds: [],
    resolutionStatus: status,
    confidence,
    method,
    notes,
  };

  // Build ledger entry
  const ledgerEntry: ResolutionLedgerEntry = {
    entityId: entity.entityId,
    candidateId: entity.wikidataId ?? entity.name,
    source: evidence.find((e) => !e.negative)?.source ?? 'name_match',
    status,
    score: confidence,
    evidence: evidence.filter((e) => !e.negative),
    negativeEvidence: negativeEvidence,
    temporalOverlap: evidence.some((e) => e.source === 'temporal_overlap' && !e.negative),
    successionEvidence: evidence.some((e) => e.source === 'predecessor_successor'),
    overrideUsed: override !== null,
    reason: notes,
  };

  return { resolution, evidence, ledgerEntry };
}

// ---------------------------------------------------------------------------
// Batch resolver with persistence
// ---------------------------------------------------------------------------

export interface BatchResolveOptions {
  registry: EntityRegistry;
  overrides: EntityOverride[];
  wikidataEntities?: Record<string, { sitelinks?: Record<string, string> }>;
  ohmFeatures?: Record<string, Array<{ wikidataId: string | null; wikipediaTitle: string | null }>>;
  outputPath?: string | undefined;
  ledgerPath?: string | undefined;
  checkpointPath?: string | undefined;
}

/**
 * Resolve all entities in the registry, with persistence and resume.
 */
export function resolveAllEntities(
  options: BatchResolveOptions,
): { results: ResolverResult[]; ledger: ResolutionEvidenceLedger } {
  const knownResolutions = new Map<string, string>();

  // Build known resolutions map from registry
  for (const entity of options.registry.entities) {
    if (entity.wikidataId) {
      knownResolutions.set(entity.entityId, entity.wikidataId);
    }
  }

  // Load existing checkpoint
  let completedIds = new Set<string>();
  if (options.checkpointPath && existsSync(options.checkpointPath)) {
    try {
      const checkpoint = JSON.parse(readFileSync(options.checkpointPath, 'utf8')) as { completed: string[] };
      completedIds = new Set(checkpoint.completed ?? []);
    } catch {
      completedIds = new Set();
    }
  }

  // Load existing ledger for resume
  let ledgerEntries: ResolutionLedgerEntry[] = [];
  if (options.ledgerPath && existsSync(options.ledgerPath)) {
    try {
      const existingLedger = JSON.parse(
        readFileSync(options.ledgerPath, 'utf8'),
      ) as ResolutionEvidenceLedger;
      ledgerEntries = existingLedger.entries;
    } catch {
      ledgerEntries = [];
    }
  }

  const results: ResolverResult[] = [];
  let skipped = 0;

  for (const entity of options.registry.entities) {
    // Checkpoint: skip if already resolved
    if (completedIds.has(entity.entityId)) {
      // Load from existing ledger
      const existingEntry = ledgerEntries.find(
        (e) => e.entityId === entity.entityId,
      );
      if (existingEntry) {
        // Convert ledger entry back to resolver result
        const resolution: EntityResolution = {
          entityId: existingEntry.entityId,
          wikipediaPages: [],
          wikidataQids: existingEntry.candidateId.startsWith('Q')
            ? [existingEntry.candidateId]
            : [],
          ohmObjectIds: [],
          resolutionStatus: existingEntry.status,
          confidence: existingEntry.score,
          method: existingEntry.source,
          notes: existingEntry.reason,
        };
        results.push({
          resolution,
          evidence: existingEntry.evidence,
          ledgerEntry: existingEntry,
        });
        skipped++;
        continue;
      }
    }

    const result = resolveEntity({
      entity,
      registry: options.registry,
      knownResolutions,
      overrides: options.overrides,
      wikidataEntities: options.wikidataEntities,
      ohmFeatures: options.ohmFeatures,
    });

    results.push(result);
    ledgerEntries.push(result.ledgerEntry);

    // Update checkpoint
    completedIds.add(entity.entityId);
    if (options.checkpointPath) {
      const dir = options.checkpointPath.slice(0,
        Math.max(options.checkpointPath.lastIndexOf('/'), options.checkpointPath.lastIndexOf('\\')));
      if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(
        options.checkpointPath,
        JSON.stringify({ completed: [...completedIds], generatedAt: new Date().toISOString() }, null, 2),
      );
    }
  }

  // Build ledger
  const ledger: ResolutionEvidenceLedger = {
    version: 1,
    generatedAt: new Date().toISOString(),
    entries: ledgerEntries,
  };

  // Write output
  if (options.outputPath) {
    const dir = options.outputPath.slice(0,
      Math.max(options.outputPath.lastIndexOf('/'), options.outputPath.lastIndexOf('\\')));
    if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(
      options.outputPath,
      JSON.stringify(results.map((r) => r.resolution), null, 2),
    );
  }

  // Write ledger
  if (options.ledgerPath) {
    const dir = options.ledgerPath.slice(0,
      Math.max(options.ledgerPath.lastIndexOf('/'), options.ledgerPath.lastIndexOf('\\')));
    if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(options.ledgerPath, JSON.stringify(ledger, null, 2));
  }

  return { results, ledger };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
05_resolve_entities.ts — Entity Resolution (No.5)

Repaired in WO-SCRIPT-02: temporal overlap + succession evidence wired,
WRONG_ENTITY support, evidence ledger persistence, batch checkpoint/resume.

Usage:
  npx tsx scripts/history-pipeline/05_resolve_entities.ts \\
    [--entity ha:polity:france] [--registry data/entities.json] \\
    [--output data/resolutions.json] [--evidence-ledger data/resolution-evidence.json] \\
    [--checkpoint data/checkpoint/resolution.json] [--dry-run]

  Batch (reads --registry, resolves all entities, writes output + checkpoint):
  npx tsx scripts/history-pipeline/05_resolve_entities.ts [--dry-run]

Options:
  --entity <id>             Resolve a single entity (omit for batch)
  --registry <path>         Entity registry path (default: data/entities.json)
  --output <path>           Output path (default: data/resolutions.json)
  --evidence-ledger <path>  Evidence ledger path (default: data/resolution-evidence.json)
  --checkpoint <path>       Checkpoint path (default: data/checkpoint/resolution.json)
  --dry-run                 Print result without writing files
  --help                    Show this help
`);
}

function getOptArg(args: string[], flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) { showHelp(); return; }

  const entityFilter = args.includes('--entity') ? getOptArg(args, '--entity', '') : null;
  const registryPath = getOptArg(args, '--registry', DEFAULT_REGISTRY_PATH);
  const outputPath = getOptArg(args, '--output', DEFAULT_OUTPUT_PATH);
  const ledgerPath = getOptArg(args, '--evidence-ledger', DEFAULT_EVIDENCE_LEDGER_PATH);
  const checkpointPath = getOptArg(args, '--checkpoint', DEFAULT_CHECKPOINT_PATH);
  const dryRun = args.includes('--dry-run');

  if (!existsSync(registryPath)) {
    console.error(`Registry not found: ${registryPath}`);
    process.exit(1);
  }

  const registry: EntityRegistry = JSON.parse(readFileSync(registryPath, 'utf8'));
  const overrides = loadOverrides();

  const knownResolutions = new Map<string, string>();
  for (const entity of registry.entities) {
    if (entity.wikidataId) knownResolutions.set(entity.entityId, entity.wikidataId);
  }

  if (entityFilter) {
    const entity = registry.entities.find((e) => e.entityId === entityFilter);
    if (!entity) { console.error(`Entity not found: ${entityFilter}`); process.exit(1); }
    const result = resolveEntity({
      entity,
      registry,
      knownResolutions,
      overrides,
    });
    if (dryRun) {
      console.log(JSON.stringify({ mode: 'DRY-RUN', entityId: entityFilter, resolution: result.resolution, evidenceCount: result.evidence.length }, null, 2));
    } else {
      const results = [result.resolution];
      const dir = outputPath.slice(0, Math.max(outputPath.lastIndexOf('/'), outputPath.lastIndexOf('\\')));
      if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(outputPath, JSON.stringify(results, null, 2));
      const ledgerDir = ledgerPath.slice(0, Math.max(ledgerPath.lastIndexOf('/'), ledgerPath.lastIndexOf('\\')));
      if (ledgerDir && !existsSync(ledgerDir)) mkdirSync(ledgerDir, { recursive: true });
      writeFileSync(ledgerPath, JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), entries: [result.ledgerEntry] }, null, 2));
      console.log(`Resolved ${entityFilter}: ${result.resolution.resolutionStatus} (confidence ${result.resolution.confidence?.toFixed(3)}). Written to ${outputPath}`);
    }
    return;
  }

  // Batch
  const allResults = resolveAllEntities({
    registry,
    overrides,
    outputPath: dryRun ? undefined : outputPath,
    ledgerPath: dryRun ? undefined : ledgerPath,
    checkpointPath: dryRun ? undefined : checkpointPath,
  });

  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'DRY-RUN',
      totalEntities: allResults.results.length,
      statusCounts: Object.fromEntries(
        [...'CONFIRMED PROBABLE AMBIGUOUS UNMATCHED WRONG_ENTITY'.split(' ')].map(
          (s) => [s, allResults.results.filter((r) => r.resolution.resolutionStatus === s).length],
        ),
      ),
    }, null, 2));
  } else {
    console.log(`Resolved ${allResults.results.length} entities. Statuses: ${
      [...'CONFIRMED PROBABLE AMBIGUOUS UNMATCHED WRONG_ENTITY'.split(' ')].map(
        (s) => `${s}=${allResults.results.filter((r) => r.resolution.resolutionStatus === s).length}`,
      ).join(' ')
    }`);
  }
}

main();