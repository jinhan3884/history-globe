# WO-SCRIPT-11-R1 — 03b Batch Ledger & Laptop Execution Repair

**STATUS: PASS** — 03b ready for laptop batch execution

| Tests | Result |
|---|---|
| All existing tests | **491/491 pass** (34 files) |
| Batch dry-run (limit 10) | ✅ COMPLETE=4, UNMATCHED=6, reconciled=true |
| Single entity live | ✅ Q142 France fetched successfully |

---

## 1. Changes

| Change | Detail |
|---|---|
| `runBatch()` | Rewritten to iterate ALL 3,004 registry entities, not just QID-bearing |
| Status model | `COMPLETE`, `UNMATCHED`, `AMBIGUOUS`, `WRONG_ENTITY`, `FAILED`, `SKIPPED_CACHE_VALID` |
| `UNMATCHED` handling | Entities without QID are classified as UNMATCHED, not skipped |
| `AMBIGUOUS`/`WRONG_ENTITY` | Read from registry `matchStatus` field |
| Checkpoint key | Changed from QID to `entityId` for consistency |
| `--limit N` | Process only first N entities |
| `--offset N` | Skip first N entities |
| `--retry-failed` | Retry only FAILED checkpoint entries |
| `--manifest <path>` | Process entities from a manifest file (list of entityIds) |
| Batch summary | Written to `reports/pipeline-script/03b-wikidata-batch-summary.json` |
| Dry-run | Full 3,004 analysis: reports QID/UNMATCHED counts, no network calls |

## 2. Laptop Execution Commands

| Use Case | Command |
|---|---|
| **A. One-entity smoke** | `npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --qid Q142 --entity ha:polity:france --request-delay 500` |
| **B. First-10 smoke** | `npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --dry-run --limit 10` |
| **C. Dry-run full 3,004** | `npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --dry-run` |
| **D. Full batch** | `npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --request-delay 500 --max-retries 3` |
| **E. Resume interrupted** | Same as full batch (automatically reuses cache + checkpoint) |
| **F. Retry failed only** | `npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --retry-failed --request-delay 500` |
| **G. Manifest subset** | `npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --manifest mylist.json --request-delay 500` |

## 3. Full Batch Expected Behavior

```
for each of 3004 HA entities:
    if resolution = WRONG_ENTITY:     → WRONG_ENTITY
    elif resolution = AMBIGUOUS:      → AMBIGUOUS
    elif no trustworthy QID:          → UNMATCHED
    elif valid current cache:         → SKIPPED_CACHE_VALID
    else fetch Wikidata:
        if success:                   → COMPLETE
        else:                         → FAILED
```

`COMPLETE + UNMATCHED + AMBIGUOUS + WRONG_ENTITY + FAILED + SKIPPED_CACHE_VALID = 3004`

## 4. Expected Counts

| Status | Expected |
|---|---|
| COMPLETE | ~1,326 (entities with valid QID + successful fetch) |
| UNMATCHED | ~1,678 (entities without QID) |
| FAILED | ~0 (bounded retries) |
| SKIPPED_CACHE_VALID | 0 (fresh batch, no existing valid cache) |

## 5. No Cache Deletion

Do NOT delete `data/checkpoint/wikidata-collection.json` or `data/sources/wikidata/*.json` between runs. The checkpoint and cache are designed for safe resume:

```bash
# Run once, stop anytime, re-run same command to resume
npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --request-delay 500 --max-retries 3
```