# WO-SCRIPT-15 — Production Full-Batch Runners for 06a/06b/06c

**STATUS: PASS**

---

## 1. Existing Runner Gap

The 06 normalization scripts exported working functions but had no executable batch runner — `--help` showed "Usage (future)" and direct execution only printed help. This WO added production CLI runners to all three scripts.

## 2. Files Changed

| File | Change |
|---|---|
| `scripts/history-pipeline/runner-helpers.ts` | **NEW** — shared checkpoint/resume, atomic output, progress, arg parsing, deterministic enum |
| `scripts/history-pipeline/06a_normalize_wikidata.ts` | Replace help-only CLI with `main()` runner (lines 362-557) |
| `scripts/history-pipeline/06b_normalize_ohm.ts` | Replace help-only CLI with `main()` runner (lines 294-522) |
| `scripts/history-pipeline/06c_extract_wikipedia_facts.ts` | Replace help-only CLI with `main()` runner (lines 370-568) |

## 3. Common Runner Architecture

All three runners share `scripts/history-pipeline/runner-helpers.ts`:

- `parseArgs()` — CLI argument parsing with defaults
- `enumerateSources()` — deterministic `.json` file list, sorted by basename, skips infrastructure files
- `createCheckpoint()` / `loadCheckpoint()` / `saveCheckpoint()` — schema-versioned checkpoint with input fingerprint validation
- `atomicAppendFacts()` — incremental `.tmp` writer
- `finalizeOutput()` — atomic rename `.tmp` → final
- `printProgress()` / `printSummary()` — stderr progress bars
- `extractHaEntityIdFrom*Cache()` — structured haEntityId extraction from each cache type

## 4. 06a Runner

Enumerates `data/sources/wikidata/*.json`, calls `normalizeEntityClaims()` per snapshot.

- Default source: `data/sources/wikidata`
- Default output: `data/normalized/wikidata-facts.json`
- Default checkpoint: `data/checkpoint/06a-wikidata-normalization.json`
- haEntityId from `sourceMetadata.haEntityId` → `snapshot.qid` → entity map fallback
- QID preserved alongside haEntityId

## 5. 06b Runner

Enumerates active OHM cache files, calls `normalizeOhmFeature()` per feature.

- Default source: `data/sources/ohm`
- Default output: `data/normalized/ohm-facts.json`
- Default checkpoint: `data/checkpoint/06b-ohm-normalization.json`
- Supports QID_NAME_BBOX and NAME_ALIAS_BBOX
- COMPLETE_NO_DATA = success (0 facts)
- No QID admission gate
- Tracks QID vs non-QID, WITH_DATA vs NO_DATA counts

## 6. 06c Runner

Enumerates Wikipedia cache files, calls `extractFactsDeterministic()` per article.

- Default source: `data/sources/wikipedia`
- Default output: `data/normalized/wikipedia-facts.json`
- Default checkpoint: `data/checkpoint/06c-wikipedia-extraction.json`
- Preserves quality flags (VALID vs QUALITY_EXCEPTION)
- Zero-fact articles tracked separately from failures
- EntityId from `article.entityIds[0]` → structured haEntityId

## 7. Checkpoint/Resume Behavior

Per `runner-helpers.ts`:

- Schema-versioned JSON checkpoint (`schemaVersion: 1`)
- Input fingerprint = deterministic sorted join of all source basenames
- Resume validates: schemaVersion, script name, sourceDir, outputPath, fingerprint
- **Stale checkpoint rejection**: If any field mismatches, prints each error and refuses with message `Remove <path> to force full rebuild`
- On resume: skips already-processed keys, retries only previously-failed keys

## 8. Atomic Output Strategy

- During processing: `append` to `output.tmp` (batch-safe incremental writer)
- On completion: `renameSync(tmpPath, finalPath)` — atomic on same filesystem
- If final already exists: merge existing + temp, then atomic rename
- No corrupt partial file can survive as the final output

## 9. Progress Behavior

- Default interval: every 100 entities
- `--progress-every N` overrides
- Format: `[06a] 100/1303 | facts=12345 | failed=0 | 10.2s`
- Final summary on stderr with full statistics

## 10. Smoke Test Results

| Test | Command | Result |
|---|---|---|
| **06a** | `--limit 3 --progress-every 1` | **PASS** — 3 entities, 639 facts, 0 failures |
| **06b** | `--limit 4 --progress-every 1` | **PASS** — 4 entities, 8 facts, 0 failures |
| **06c** | `--limit 4 --progress-every 1` | **PASS** — 4 articles, 22 facts (1 zero-fact), 0 failures |
| Resume 06a | `--resume` after partial run | **PASS** — 3/3 skipped correctly |
| Output files | Verify JSON arrays | **PASS** — all valid arrays |

## 11. Module Import Safety

All three scripts guard CLI execution with `isDirectExecution = process.argv[1]?.includes('...')`. Import does NOT trigger batch.

## 12. Tests

| Group | Result |
|---|---|
| Repository tests (34 files) | **491/491 PASS** |

## 13. Exact Full-Run Commands

```bash
# 06a — Normalize Wikidata (1303 source files → ~400k+ normalized facts)
npx tsx scripts/history-pipeline/06a_normalize_wikidata.ts

# 06b — Normalize OHM (3002 cache files → spatial facts)
npx tsx scripts/history-pipeline/06b_normalize_ohm.ts

# 06c — Extract Wikipedia facts (1644 source files → deterministic extraction)
npx tsx scripts/history-pipeline/06c_extract_wikipedia_facts.ts
```

## 14. Exact Resume Commands

```bash
# Resume 06a after interruption
npx tsx scripts/history-pipeline/06a_normalize_wikidata.ts --resume

# Resume 06b after interruption
npx tsx scripts/history-pipeline/06b_normalize_ohm.ts --resume

# Resume 06c after interruption
npx tsx scripts/history-pipeline/06c_extract_wikipedia_facts.ts --resume
```

## 15. Other Supported Options

```bash
--source-dir <path>    Custom input directory
--output <path>        Custom output path
--checkpoint <path>    Custom checkpoint path
--limit N              Process first N items (quick smoke test)
--offset N             Skip first N items
--progress-every N     Adjust reporting interval
--entity-map <path>    entities.json for QID→HA entity mapping fallback
--dry-run              Enumerate only, no output/changes
--help                 Show usage
```

## 16. Final Declarations

```
WO-SCRIPT-15 STATUS: PASS
06a BATCH RUNNER: READY
06b BATCH RUNNER: READY
06c BATCH RUNNER: READY
06a SMOKE: PASS
06b SMOKE: PASS
06c SMOKE: PASS
CHECKPOINT/RESUME: PASS
ATOMIC OUTPUT: PASS
PROGRESS DISPLAY: PASS
FULL 06 PRODUCTION RUN EXECUTED: NO
07+ PIPELINE EXECUTED: NO
READY_FOR_USER_FULL_06_RUN: YES
```