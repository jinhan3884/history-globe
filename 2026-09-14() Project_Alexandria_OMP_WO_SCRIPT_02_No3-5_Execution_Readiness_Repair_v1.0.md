# Project Alexandria / History Atlas
## OMP WO-SCRIPT-02 — No.3–5 Execution Readiness Repair v1.0
### Source Collection · Raw Store · Entity Resolution — Repair Only, No Data Execution

**Priority:** HIGH  
**Execution agent:** OMP / OpenCode  
**Project:** History Atlas / Project Alexandria  
**Parent:** WO-SCRIPT-01 — Historical Data Pipeline Script-Only Implementation  
**Basis:** `pipeline-script-audit.docx` dated 2026-09-14  
**Scope:** **No.3–No.5 repair only**  
**Mode:** CODE REPAIR ONLY — DO NOT EXECUTE REAL COLLECTION

---

# 0. Purpose

The first script-authoring WO created the numbered historical-data pipeline scripts. The subsequent audit found that No.3–5 are structurally present but are **not yet ready for safe production-scale execution**.

This WO fixes only the execution-readiness defects in:

```text
03a_collect_wikipedia.ts
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
```

Do not redesign the historical pipeline.

Do not modify No.6–No.21 except for a minimal shared type/helper change that is strictly required for No.3–5 compatibility.

Do not fetch any real Wikipedia/Wikidata/OHM data in this WO.

---

# 1. Audit findings that this WO MUST repair

The audit identified the following relevant issues.

## Critical

### F-1 — 03c defaults to general OSM Overpass, not OHM

Current default:

```text
overpass-api.de
```

This risks retrieving modern OpenStreetMap features instead of OpenHistoricalMap data.

Required behavior:

```text
OpenHistoricalMap-specific Overpass endpoint
```

The existing declared OHM API constant is currently unused.

### F-2 — No.5 never emits WRONG_ENTITY

The resolution status type supports:

```text
CONFIRMED
PROBABLE
AMBIGUOUS
UNMATCHED
WRONG_ENTITY
```

but current code has no path that produces `WRONG_ENTITY`.

This must be corrected.

### F-3 — No.5 temporal/succession evidence is dead code

The audit found that:

```text
checkTemporalOverlap(...)
resolveBySuccession(...)
```

exist but are not actually invoked in `resolveEntity`.

They must become real resolution evidence.

## Warnings

### W-1 — MAX_RETRIES is declared but unused

Applies to:

```text
03a
03b
03c
```

Actual retry/backoff must be implemented.

### W-2 — delayMs is unused

Applies to:

```text
03b
03c
```

Actual pacing/rate-limit delay must be implemented.

### W-3 — Raw-source manifest update is not atomic

`storeRawSource()` and `updateManifest()` are separate.

A caller can successfully write the raw payload but forget to update the manifest.

The operation must become one safe logical transaction.

The audit also reports that `--import-dir` batch CLI is not implemented.

### Additional readiness gap — No batch checkpoint/restart state

No.3–5 currently lack a reliable batch progress ledger.

Cache-first behavior is useful but is not the same as explicit batch progress/restart.

A production-scale run across thousands of entities must be resumable and auditable.

---

# 2. Hard execution restrictions

This WO is repair-only.

## Allowed

- inspect the existing No.3–5 scripts;
- modify those scripts;
- add minimal shared helpers/types required by No.3–5;
- add unit tests for deterministic logic;
- add mock/fake network tests;
- add CLI help/validation;
- add batch checkpoint/restart infrastructure;
- add configuration validation;
- run local unit tests that use no external network;
- run TypeScript typecheck for modified files/project if safe.

## Forbidden

- real Wikipedia API calls;
- real Wikidata API/SPARQL calls;
- real OHM/Overpass calls;
- OpenRouter calls;
- local LLM calls;
- Narrative generation;
- production corpus collection;
- modification of existing historical data;
- polygon/KG/K2 rebuild;
- No.6–21 redesign;
- PostgreSQL migration;
- Cesium/UI changes;
- subagents;
- task batches;
- multiple writers.

**Use one coding agent and one writer only.**

---

# 3. No.3a — Wikipedia collector repair

File:

```text
03a_collect_wikipedia.ts
```

Keep the existing cache-first and revision-dedup behavior.

Add the following.

## 3.1 Real retry logic

Implement bounded retry around transient network/API failures.

Requirements:

```text
MAX_RETRIES = configurable
exponential backoff
jitter
Retry-After support where available
```

Do not retry permanent client/configuration errors blindly.

Classify at least:

```text
SUCCESS
RETRYABLE_ERROR
PERMANENT_ERROR
RATE_LIMITED
```

Do not create a new agent/task for a retry.

Retry in the same worker.

## 3.2 Polite request pacing

Add configurable delay/pacing for batch mode.

The collector must not fire thousands of requests back-to-back.

Do not hardcode a single universal delay if current code already exposes configuration.

## 3.3 Batch checkpoint support

Add a reusable batch execution/checkpoint layer capable of recording per entity:

```text
entity_id
source = wikipedia
status
attempt_count
last_attempt_at
completed_at
source_revision
output_path
error_code
error_message
```

Required statuses:

```text
PENDING
IN_PROGRESS
COMPLETE
RETRY
FAILED
SKIPPED_CACHE_VALID
```

On restart:
- COMPLETE + valid fingerprint/cache → skip;
- interrupted IN_PROGRESS → return to retryable state safely;
- FAILED remains visible and does not disappear.

## 3.4 Preserve existing source metadata

Do not weaken:
- page ID;
- revision ID;
- canonical title;
- URL;
- section hierarchy;
- History body;
- language;
- retrieval metadata.

---

# 4. No.3b — Wikidata collector repair

File:

```text
03b_collect_wikidata.ts
```

Preserve the current real-claim retrieval structure.

## 4.1 Use actual retry/backoff

Wire the existing retry constants/options into real behavior.

Use:
- bounded retry;
- exponential backoff;
- jitter;
- Retry-After if present.

## 4.2 Use actual delayMs

`delayMs` must no longer be unused.

Apply it between batch requests or through a shared rate-control helper.

## 4.3 Batch checkpoint/restart

Use the same checkpoint contract as No.3a.

Per QID/entity record:
- attempt count;
- status;
- revision;
- output path;
- last error;
- timestamps.

## 4.4 No arbitrary historical PID whitelist

Do not introduce a short fixed property whitelist as the definition of historical relevance.

The collector should preserve actual claims/qualifiers/references needed by later normalization.

No historical interpretation is required in this WO.

---

# 5. No.3c — OHM collector repair

File:

```text
03c_collect_ohm.ts
```

This is the highest-priority collection fix.

## 5.1 Correct the default endpoint

The default must point to the **OpenHistoricalMap-specific service**, not general modern OSM Overpass.

Do not guess silently.

Use the actual OHM endpoint already intended by the repository/configuration and validate that the configured endpoint belongs to the expected OHM service.

If a user explicitly overrides the endpoint, preserve override support.

Add startup validation:

```text
sourceMode = OHM
endpoint = ...
```

If the default/configured endpoint appears to be a general OSM endpoint while sourceMode is OHM, fail fast with a clear error instead of collecting wrong data.

## 5.2 Use the existing OHM constant/config

Remove or fix dead configuration so the canonical endpoint definition is actually consumed.

Avoid two competing endpoint constants.

## 5.3 Retry/backoff/rate control

Implement the same safe behavior as the other collectors:

```text
bounded retries
Retry-After
exponential backoff
jitter
delayMs
```

## 5.4 Batch checkpoint/restart

Use the shared collection progress ledger.

The checkpoint must distinguish:
- no result;
- successful result with zero features;
- request failure;
- invalid query;
- invalid entity mapping.

Zero OHM features is not automatically an error.

## 5.5 Preserve OHM semantics

Collected feature records must preserve:
- OHM object ID/type;
- geometry;
- tags;
- start/end date;
- source tags;
- Wikidata/Wikipedia tags;
- chronology relation if available;
- query identity;
- retrieval metadata.

Do not convert OHM geometry into canonical HA polygon in No.3.

---

# 6. Shared collection infrastructure

Prefer one shared helper rather than three incompatible retry/checkpoint implementations.

A suitable repository-compatible helper may provide:

```text
retryWithBackoff()
sleep()
parseRetryAfter()
loadCheckpoint()
updateCheckpoint()
markComplete()
markFailure()
validateCacheFingerprint()
```

Names may follow the existing codebase.

The helper must remain deterministic and single-process friendly.

Do not introduce Redis, message brokers, cloud queues, or new infrastructure.

For the current stage, local JSON/SQLite/file-based progress is acceptable.

---

# 7. No.4 — Raw Source Store repair

File:

```text
04_store_raw_sources.ts
```

## 7.1 Make payload + manifest update one safe operation

The public write API must not require the caller to remember a second `updateManifest()` call.

Conceptually:

```text
storeRawSource(...)
   ↓
validate
   ↓
write payload safely
   ↓
update manifest safely
   ↓
commit success
```

If an error occurs:
- do not leave a manifest claiming a missing file;
- do not silently lose the previous valid source version.

Use safe write patterns such as temporary file + atomic rename where appropriate.

Preserve archive-on-change behavior.

## 7.2 Implement batch import CLI

The audit reports that:

```text
--import-dir
```

is documented but missing.

Implement it.

Required behavior:
- enumerate supported raw source files;
- import sequentially;
- validate each;
- use the same atomic store/manifest path;
- emit summary;
- support checkpoint/restart if interrupted.

Do not actually run it against current data in this WO.

## 7.3 Manifest integrity validation

Add a local verification function/CLI-safe mode that can detect:

```text
manifest entry without file
file without manifest entry
checksum mismatch
duplicate source/version identity
```

This validation may be unit-tested locally.

---

# 8. No.5 — Entity Resolution repair

File:

```text
05_resolve_entities.ts
```

This script is critical because a wrong entity contaminates every later stage.

## 8.1 Wire temporal overlap into resolveEntity

The existing temporal evidence function must actually contribute to the resolution result.

For candidate source mappings compare:
- HA entity validity;
- source entity validity;
- article/item historical dates where available;
- known time overlap.

A non-overlapping historical identity must not receive the same score as a temporally compatible one.

## 8.2 Wire succession/predecessor evidence

Use the existing succession resolution logic in the main resolver.

Predecessor/successor relationships are evidence, not automatic identity equivalence.

Do not merge different historical entities merely because one succeeds another.

## 8.3 Implement WRONG_ENTITY

A candidate must be capable of becoming:

```text
WRONG_ENTITY
```

when there is positive evidence that the resolved source belongs to another identity.

Examples of evidence:
- contradictory QID/sitelink;
- name collision with incompatible entity type;
- impossible temporal range;
- incompatible predecessor/successor chain;
- explicit verified override rejecting the candidate.

Do not misuse WRONG_ENTITY for ordinary uncertainty.

Use:

```text
AMBIGUOUS
```

when competing plausible mappings remain.

Use:

```text
UNMATCHED
```

when no credible mapping exists.

## 8.4 Resolution evidence ledger

Every resolution must retain the evidence used.

Minimum logical structure:

```text
entity_id
candidate_id
source
status
score
evidence[]
negative_evidence[]
temporal_overlap
succession_evidence
override_used
reason
```

Avoid opaque “score only” mapping.

## 8.5 Persist resolution output

The audit reports No.5 is currently in-memory only.

Add safe output persistence and restartability.

Do not require recomputing all 3,004 entities after interruption.

Use stable entity IDs.

---

# 9. Batch execution design for No.3–5

The next WO will actually execute data collection.

Prepare for that now.

The intended execution pattern is:

```text
entity queue
   ↓
one worker
   ↓
03a Wikipedia
03b Wikidata
03c OHM
   ↓
04 Raw Store
   ↓
05 Entity Resolution
   ↓
checkpoint
   ↓
next entity
```

This WO does NOT execute that flow.

The implementation must support:
- single worker;
- resumable checkpoint;
- idempotent re-run;
- cache-first behavior;
- no duplicate write;
- failure ledger;
- no subagent creation.

Do not design thousands of entities as thousands of agents.

---

# 10. Configuration contract

No API key or endpoint secret may be embedded in code.

Provide clear configuration for:

```text
Wikipedia endpoint
Wikidata endpoint
OHM endpoint
User-Agent where required
request delay
max retries
backoff base/max
cache paths
raw source path
checkpoint path
resolution output path
```

Print safe configuration metadata in `--help` or dry validation mode.

Never print secrets.

For OHM, make the selected endpoint highly visible because choosing OSM instead of OHM is a high-impact data-quality error.

---

# 11. Tests required in this WO

Local/mocked tests only.

No live network tests.

At minimum test:

### Collection retry
- succeeds first try;
- transient error → retries → succeeds;
- Retry-After honored;
- retry limit reached;
- permanent error not endlessly retried.

### Checkpoint
- completed entity skipped on restart;
- interrupted entity safely retried;
- failure preserved;
- cache-valid entity skipped.

### OHM endpoint
- default is OHM-specific;
- general OSM endpoint is rejected in OHM mode unless explicitly allowed for a diagnostic mode;
- override path works.

### Raw store
- payload + manifest consistent;
- same checksum idempotent;
- changed payload archived;
- simulated failure does not corrupt manifest.

### Entity resolution
- CONFIRMED;
- PROBABLE;
- AMBIGUOUS;
- UNMATCHED;
- WRONG_ENTITY;
- temporal incompatibility affects resolution;
- succession evidence is actually invoked;
- wrong-name collision can be rejected.

Tests should use fixtures/mocks only.

---

# 12. Do NOT fix later-stage audit findings here

The audit also found problems in No.12, No.13, No.18b, and No.20.

Do NOT repair them in this WO.

Specifically leave for later:
- No.12 territory/government/adminStatus null issue;
- No.12/13 K2 integration;
- No.13 DetectedChange vs ChangeRecord mismatch;
- No.18b CLI wiring;
- No.20 QA runner;
- No.6C/16 concrete LLM adapters.

This strict scope prevents another broad uncontrolled rewrite.

---

# 13. Acceptance criteria

This WO passes only if all of the following are demonstrated by code inspection and local/mocked tests:

```text
03a retry/backoff actually wired
03b retry/backoff + delay actually wired
03c OHM-specific endpoint is the safe default
03c cannot silently use modern OSM as OHM
03c retry/backoff + delay actually wired

shared batch checkpoint exists
No.3 batch work is resumable
retry does not create agents

04 raw write + manifest update is one safe operation
04 --import-dir exists
04 manifest integrity validation exists

05 temporal-overlap evidence is used
05 succession evidence is used
05 WRONG_ENTITY can actually occur
05 resolution evidence is persisted
05 batch resolution is resumable

No real external API calls during this WO
No LLM calls
No production data mutation
No No.6–21 redesign
No subagents
No parallel writers
```

---

# 14. Required report

Create:

```text
reports/pipeline-script/
WO-SCRIPT-02-no3-5-readiness-repair.md
```

Report:

```text
WO-SCRIPT-02 STATUS: PASS / PARTIAL / FAIL

1. Files modified
2. F-1 repair — OHM endpoint
3. F-2 repair — WRONG_ENTITY
4. F-3 repair — temporal/succession wiring
5. W-1 repair — retry
6. W-2 repair — delay/rate control
7. W-3 repair — atomic manifest + import CLI
8. Batch checkpoint/restart implementation
9. Local/mock tests and exact results
10. External API calls made: MUST BE 0
11. LLM calls made: MUST BE 0
12. Production records modified: MUST BE 0
13. Remaining blockers before No.3–5 real execution
```

Do not report historical-data coverage because no real collection occurs in this WO.

---

# 15. OMP EXECUTION PROMPT

Implement **WO-SCRIPT-02 — No.3–5 Execution Readiness Repair v1.0**.

The pipeline-script audit found that No.3–5 must be repaired before real data collection.

Repair ONLY:

```text
03a_collect_wikipedia.ts
03b_collect_wikidata.ts
03c_collect_ohm.ts
04_store_raw_sources.ts
05_resolve_entities.ts
```

and minimal shared helpers/types required by them.

Mandatory repairs:

1. `03c` must use the OpenHistoricalMap-specific endpoint by default and must not silently collect modern OSM data.
2. `03a/03b/03c` must implement real bounded retry, exponential backoff, jitter, and Retry-After handling.
3. `03b/03c` must actually apply configured request delay/rate control.
4. No.3 collection must have persistent per-entity batch checkpoint/restart state.
5. `04_store_raw_sources` must atomically maintain payload + manifest and implement the documented batch import CLI.
6. `05_resolve_entities` must actually use temporal overlap and succession evidence.
7. `05` must be able to emit `WRONG_ENTITY` when positive contradictory evidence exists.
8. `05` must persist evidence-based resolution results and support resumable batch execution.

Use one coding agent and one writer only.

DO NOT call Wikipedia, Wikidata, OHM, OpenRouter, Qwen, or any other external API/LLM in this WO.

DO NOT execute production collection.

DO NOT modify No.6–21 except for a strictly necessary shared type/helper compatibility change.

DO NOT modify historical data, polygons, KG, Time Bar, Cesium UI, runtime index, or database architecture.

Use only local/mock tests.

The purpose is to make No.3–5 genuinely safe and resumable for the NEXT work order, which will perform the first real source collection.

**REPAIR THE COLLECTORS. REPAIR THE RAW STORE. REPAIR ENTITY RESOLUTION. DO NOT COLLECT DATA YET.**
