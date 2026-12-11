/**
 * Project Alexandria — Historical Data Pipeline Manifest v1.0
 *
 * Canonical registry of every pipeline script (No.1–No.21) with:
 *   - status (IMPLEMENTED / WRAPPED / NEW)
 *   - existing implementation reference
 *   - required output
 *
 * Run: npx tsx scripts/history-pipeline/pipeline-manifest.ts
 *
 * This file is the single source of truth for which scripts exist and
 * what they delegate to.
 */

// ---------------------------------------------------------------------------
// Manifest data
// ---------------------------------------------------------------------------

export interface PipelineScript {
  number: string;
  name: string;
  category: PipelineCategory;
  status: 'IMPLEMENTED' | 'WRAPPED' | 'NEW';
  file: string;
  description: string;
  existingImpl: string | null;
  dependencies: string[];
}

export type PipelineCategory =
  | 'A — Source Collection & Entity Resolution'
  | 'B — Normalization & Temporal Alignment'
  | 'C — Union & Historical Reasoning'
  | 'D — Narrative & Service Data'
  | 'E — Service & Maintenance';

export const PIPELINE_MANIFEST: PipelineScript[] = [
  // ===== Category A — Source Collection & Entity Resolution =====
  {
    number: 'No.1',
    name: 'Baseline Freeze',
    category: 'A — Source Collection & Entity Resolution',
    status: 'IMPLEMENTED',
    file: 'scripts/history-pipeline/01_baseline_freeze.ts',
    description:
      'Freeze original polygon source files with checksums. ' +
      'Existing implementation is authoritative; no new script created.',
    existingImpl: 'data/raw/* (original GeoJSON files), data/entities.json',
    dependencies: [],
  },
  {
    number: 'No.2',
    name: 'HA Spatial-Time Axis',
    category: 'A — Source Collection & Entity Resolution',
    status: 'IMPLEMENTED',
    file: 'scripts/history-pipeline/02_spatial_time_axis.ts',
    description:
      'Entity registry, polygon time slices, SpatialState, K2 temporal ' +
      'ordering, Entity+Year/Interval resolver, Time Bar. ' +
      'Existing implementation is authoritative; no new script created.',
    existingImpl:
      'scripts/extract-entities.ts, scripts/build-kg.ts, ' +
      'src/kg/builder.ts, src/kg/transforms/spatialStates.ts',
    dependencies: ['No.1'],
  },
  {
    number: 'No.3a',
    name: 'Collect Wikipedia',
    category: 'A — Source Collection & Entity Resolution',
    status: 'NEW',
    file: 'scripts/history-pipeline/03a_collect_wikipedia.ts',
    description:
      'Prepare cache-first, resumable Wikipedia article retrieval ' +
      '(entity article, history-of article, section hierarchy, revision tracking).',
    existingImpl:
      'scripts/research-n5/retrieve-entity-sources.ts (retrieveWikipedia fn)',
    dependencies: ['No.2'],
  },
  {
    number: 'No.3b',
    name: 'Collect Wikidata',
    category: 'A — Source Collection & Entity Resolution',
    status: 'NEW',
    file: 'scripts/history-pipeline/03b_collect_wikidata.ts',
    description:
      'Prepare cache-first, resumable Wikidata entity retrieval ' +
      '(full claims, qualifiers, references, ranks, temporal qualifiers, sitelinks).',
    existingImpl:
      'scripts/research-n3/wikidata-facts.ts (loadWikidataEntity, extractStatements), ' +
      'scripts/match-wikidata.ts, scripts/build-knowledge.ts',
    dependencies: ['No.2'],
  },
  {
    number: 'No.3c',
    name: 'Collect OHM',
    category: 'A — Source Collection & Entity Resolution',
    status: 'NEW',
    file: 'scripts/history-pipeline/03c_collect_ohm.ts',
    description:
      'Prepare OHM feature retrieval (features linked to entity/time/geography, ' +
      'geometry, tags, start/end dates, chronology relations).',
    existingImpl: null,
    dependencies: ['No.2'],
  },
  {
    number: 'No.4',
    name: 'Raw Source Store',
    category: 'A — Source Collection & Entity Resolution',
    status: 'NEW',
    file: 'scripts/history-pipeline/04_store_raw_sources.ts',
    description:
      'Immutable raw source snapshot storage: source type, entity mapping, ' +
      'source ID, URL, revision, retrieved_at, payload path, checksum, language.',
    existingImpl: 'data/knowledge/*.cache.json (Wikidata/Wikipedia caches)',
    dependencies: ['No.3a', 'No.3b', 'No.3c'],
  },
  {
    number: 'No.5',
    name: 'Entity Resolution',
    category: 'A — Source Collection & Entity Resolution',
    status: 'NEW',
    file: 'scripts/history-pipeline/05_resolve_entities.ts',
    description:
      'Cross-source entity resolution: HA Entity ↔ Wikipedia page(s) ↔ ' +
      'Wikidata QID(s) ↔ OHM object(s). Outputs CONFIRMED/PROBABLE/AMBIGUOUS/UNMATCHED.',
    existingImpl:
      'scripts/match-wikidata.ts, scripts/extract-entities.ts, ' +
      'src/knowledge/entityRegistry.ts',
    dependencies: ['No.2', 'No.3a', 'No.3b', 'No.3c'],
  },

  // ===== Category B — Normalization & Temporal Alignment =====
  {
    number: 'No.6a',
    name: 'Normalize Wikidata',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/06a_normalize_wikidata.ts',
    description:
      'Convert deterministic Wikidata claims into HistoricalFact/Event/State/Relationship schema.',
    existingImpl:
      'scripts/research-n3/wikidata-facts.ts (extractStatements returns HistoricalFact[])',
    dependencies: ['No.3b', 'No.4'],
  },
  {
    number: 'No.6b',
    name: 'Normalize OHM',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/06b_normalize_ohm.ts',
    description:
      'Convert OHM feature records into structured historical spatial facts.',
    existingImpl: null,
    dependencies: ['No.3c', 'No.4'],
  },
  {
    number: 'No.6c',
    name: 'Extract Wikipedia Facts',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/06c_extract_wikipedia_facts.ts',
    description:
      'LLM-extraction orchestration script for Wikipedia articles. ' +
      'Model-provider agnostic. Do NOT execute LLM in this WO.',
    existingImpl:
      'scripts/research-n4/union-authoring.ts, src/research/prompt.ts',
    dependencies: ['No.3a', 'No.4'],
  },
  {
    number: 'No.7',
    name: 'Temporal Normalization',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/07_normalize_temporal.ts',
    description:
      'Normalize historical items into temporal semantics: POINT_EVENT, ' +
      'DURATION_EVENT, STATE, PROCESS, UNDATED_CONTEXT.',
    existingImpl:
      'scripts/research-n5/temporal-projection.ts (extractYears, normalizeContext)',
    dependencies: ['No.6a', 'No.6b', 'No.6c'],
  },
  {
    number: 'No.8',
    name: 'Build Historical Timeline',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/08_build_historical_timeline.ts',
    description:
      'Merge normalized items per entity; sort by temporal semantics; ' +
      'preserve provenance, overlaps, uncertainty, and conflicting dates.',
    existingImpl: 'data/change-cause/entity-timeline.json (existing patterns)',
    dependencies: ['No.7'],
  },
  {
    number: 'No.9',
    name: 'Slice to Atlas Intervals',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/09_slice_to_atlas_intervals.ts',
    description:
      'Assign historical facts/events/states/processes to the correct ' +
      'HA intervals using temporal relationships (WITHIN, OVERLAPS, STARTS_IN, etc.).',
    existingImpl:
      'scripts/research-n4/build-contexts.ts (HistoricalContext construction)',
    dependencies: ['No.8', 'No.2'],
  },
  {
    number: 'No.10',
    name: 'Build Interval Package',
    category: 'B — Normalization & Temporal Alignment',
    status: 'NEW',
    file: 'scripts/history-pipeline/10_build_interval_package.ts',
    description:
      'Create reusable HistoricalIntervalPackage: entity_id, interval, ' +
      'spatial_state, facts (Wikipedia/Wikidata/OHM/KG), assignments, conflicts.',
    existingImpl:
      'data/research/entity-time/packs/ (N4 EvidencePack pattern)',
    dependencies: ['No.9', 'No.5'],
  },

  // ===== Category C — Union & Historical Reasoning =====
  {
    number: 'No.11',
    name: 'Build Interval Union',
    category: 'C — Union & Historical Reasoning',
    status: 'NEW',
    file: 'scripts/history-pipeline/11_build_interval_union.ts',
    description:
      'Construct U = Wikipedia ∪ Wikidata ∪ OHM ∪ HA KG. ' +
      'No intersection gate, no K2 admission gate, no cause gate. ' +
      'Semantic duplicate merge only; all provenance retained.',
    existingImpl:
      'scripts/research-n4/union-authoring.ts (EvidencePack from multiple streams)',
    dependencies: ['No.10'],
  },
  {
    number: 'No.12',
    name: 'Build Observation',
    category: 'C — Union & Historical Reasoning',
    status: 'NEW',
    file: 'scripts/history-pipeline/12_build_observation.ts',
    description:
      'Construct structured Observation records from the interval union: ' +
      'status, territory, government, administrative status, relationships.',
    existingImpl:
      'scripts/build-change-cause-db.ts (ObservationRecord from KG spatial states)',
    dependencies: ['No.11'],
  },
  {
    number: 'No.13',
    name: 'Detect Changes',
    category: 'C — Union & Historical Reasoning',
    status: 'NEW',
    file: 'scripts/history-pipeline/13_detect_changes.ts',
    description:
      'Build structured Change candidates from before/after states: ' +
      'K2 territorial changes, political/constitutional/governmental changes.',
    existingImpl:
      'scripts/run-temporal-change.ts (K2 temporal change detection), ' +
      'scripts/build-change-cause-db.ts (ChangeRecord generation)',
    dependencies: ['No.12'],
  },
  {
    number: 'No.14',
    name: 'Research Causes',
    category: 'C — Union & Historical Reasoning',
    status: 'NEW',
    file: 'scripts/history-pipeline/14_research_causes.ts',
    description:
      'Orchestration/research-queue script. Identify Changes requiring cause ' +
      'research, assemble evidence, generate research tasks. Distinguish researched ' +
      'vs not researched. No LLM call in this WO.',
    existingImpl:
      'scripts/enrich-causes.ts, scripts/research-n1-causes.ts, ' +
      'src/changeCause/service.ts',
    dependencies: ['No.13'],
  },
  {
    number: 'No.15a',
    name: 'Research Drivers',
    category: 'C — Union & Historical Reasoning',
    status: 'NEW',
    file: 'scripts/history-pipeline/15a_research_drivers.ts',
    description:
      'Prepare driver-research tasks across political, strategic, economic, ' +
      'social, religious, dynastic, colonial, institutional contexts. ' +
      'Do not infer motive from expansion/war/contraction alone.',
    existingImpl: 'scripts/research-n1-causes.ts (driver extraction patterns)',
    dependencies: ['No.14'],
  },
  {
    number: 'No.15b',
    name: 'Verify Evidence',
    category: 'C — Union & Historical Reasoning',
    status: 'NEW',
    file: 'scripts/history-pipeline/15b_verify_evidence.ts',
    description:
      'Deterministic verification framework: claim → source evidence, date, ' +
      'identity, geography, numerical quantities, causal scope, temporal consistency.',
    existingImpl:
      'src/changeCause/narrative.ts, src/validation/crossSource.ts, ' +
      'src/validation/temporal.ts',
    dependencies: ['No.14', 'No.15a'],
  },

  // ===== Category D — Narrative & Service Data =====
  {
    number: 'No.16',
    name: 'Author Narrative',
    category: 'D — Narrative & Service Data',
    status: 'NEW',
    file: 'scripts/history-pipeline/16_author_narrative.ts',
    description:
      'Narrative authoring orchestrator. Provider/model agnostic; local/cloud ' +
      'adapter interface. Chunked authoring, claim IDs attached to output. ' +
      'Do NOT execute Narrative generation in this WO.',
    existingImpl:
      'scripts/build-narratives.ts, scripts/research-n4/union-authoring.ts, ' +
      'scripts/research-n5/process_six.py',
    dependencies: ['No.10', 'No.13', 'No.14', 'No.15a'],
  },
  {
    number: 'No.17',
    name: 'Audit Narrative Completeness',
    category: 'D — Narrative & Service Data',
    status: 'NEW',
    file: 'scripts/history-pipeline/17_audit_narrative_completeness.ts',
    description:
      'For every accepted union fact: represented in narrative OR explicit ' +
      'justified disposition. Detect missing/truncated facts, unsupported claims.',
    existingImpl:
      'scripts/build-n2-report.ts, scripts/apply-n1-manual-qa.ts',
    dependencies: ['No.16', 'No.11'],
  },
  {
    number: 'No.18a',
    name: 'Build Runtime Index',
    category: 'D — Narrative & Service Data',
    status: 'NEW',
    file: 'scripts/history-pipeline/18a_build_runtime_index.ts',
    description:
      'Prepare deployable runtime index: Entity + Year → AtlasInterval → ' +
      'HistoricalIntervalPackage → Narrative/Data/Sources.',
    existingImpl:
      'scripts/build-ui-index.ts, scripts/research-n4/build-runtime-index.ts, ' +
      'scripts/build-ui-bundle.ts',
    dependencies: ['No.16', 'No.17'],
  },
  {
    number: 'No.18b',
    name: 'Export Structured Data',
    category: 'D — Narrative & Service Data',
    status: 'NEW',
    file: 'scripts/history-pipeline/18b_export_structured_data.ts',
    description:
      'Database-neutral structured export. Design for future PostgreSQL/JSONB ' +
      'adoption without rewriting the historical pipeline.',
    existingImpl: 'data/kg/*.json, data/change-cause/*.json (existing JSON artifacts)',
    dependencies: ['No.11', 'No.12', 'No.13'],
  },

  // ===== Category E — Service & Maintenance =====
  {
    number: 'No.19',
    name: 'History Runtime Adapter',
    category: 'E — Service & Maintenance',
    status: 'NEW',
    file: 'scripts/history-pipeline/19_history_runtime_adapter.ts',
    description:
      'Connect the existing Cesium/UI layer to the future runtime index. ' +
      'Contract: entity_id + selected_year → resolved interval → account → data → sources.',
    existingImpl: 'src/app.ts, src/knowledge/knowledgeService.ts',
    dependencies: ['No.18a'],
  },
  {
    number: 'No.20',
    name: 'QA Historical Pipeline',
    category: 'E — Service & Maintenance',
    status: 'NEW',
    file: 'scripts/history-pipeline/20_qa_historical_pipeline.ts',
    description:
      'QA definitions for future execution. Fixture scenarios: UK 1914, ' +
      'France 1945, Spain 1938/1920, Hungary 1750, Namibia 1945, ' +
      'Ottoman 1700, no-K2-change, source-only facts, dataset boundary cases.',
    existingImpl: 'tests/ (existing test suite)',
    dependencies: ['No.18a'],
  },
  {
    number: 'No.21',
    name: 'Incremental Update',
    category: 'E — Service & Maintenance',
    status: 'NEW',
    file: 'scripts/history-pipeline/21_update_incremental.ts',
    description:
      'Avoid full rebuild when one source changes. Fingerprint/checksum-driven ' +
      'dependency invalidation: raw → normalized → timeline → interval → union → narrative → index.',
    existingImpl: null,
    dependencies: [
      'No.3a',
      'No.3b',
      'No.3c',
      'No.4',
      'No.5',
      'No.6a',
      'No.6b',
      'No.6c',
      'No.7',
      'No.8',
      'No.9',
      'No.10',
      'No.11',
      'No.12',
      'No.13',
      'No.14',
      'No.15a',
      'No.15b',
      'No.16',
      'No.17',
      'No.18a',
      'No.18b',
    ],
  },
];

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function showHelp(): void {
  console.log(`
Project Alexandria — Historical Data Pipeline Manifest v1.0
Usage: npx tsx scripts/history-pipeline/pipeline-manifest.ts [--help|--list|--status]

Commands:
  --help     Show this help
  --list     List all pipeline scripts with numbers and categories
  --status   Show implementation status summary

Pipeline categories:
  A — Source Collection & Entity Resolution (No.1–No.5)
  B — Normalization & Temporal Alignment (No.6–No.10)
  C — Union & Historical Reasoning (No.11–No.15b)
  D — Narrative & Service Data (No.16–No.18b)
  E — Service & Maintenance (No.19–No.21)
`);
}

function listAll(): void {
  for (const script of PIPELINE_MANIFEST) {
    const statusIcon =
      script.status === 'IMPLEMENTED'
        ? '[x]'
        : script.status === 'WRAPPED'
          ? '[~]'
          : '[ ]';
    console.log(`  ${statusIcon} ${script.number} — ${script.name}`);
    console.log(`      File: ${script.file}`);
    if (script.existingImpl) {
      console.log(`      Reuses: ${script.existingImpl}`);
    }
    console.log();
  }
}

function showStatus(): void {
  const counts = { IMPLEMENTED: 0, WRAPPED: 0, NEW: 0 };
  for (const s of PIPELINE_MANIFEST) {
    counts[s.status]++;
  }
  const total = PIPELINE_MANIFEST.length;
  console.log(`Pipeline manifest status (${total} scripts):`);
  console.log(`  IMPLEMENTED (No.1–No.2, not recreated): ${counts.IMPLEMENTED}`);
  console.log(`  WRAPPED:                               ${counts.WRAPPED}`);
  console.log(`  NEW (authored in this WO):              ${counts.NEW}`);
  console.log();
  console.log('Scripts authored in this WO:');
  for (const s of PIPELINE_MANIFEST) {
    if (s.status === 'NEW') {
      console.log(`  ${s.number} — ${s.file}`);
    }
  }
}

const flag = process.argv[2] ?? '--help';
if (flag === '--list') listAll();
else if (flag === '--status') showStatus();
else showHelp();
