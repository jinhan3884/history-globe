# WO-SCRIPT-13-R1 — Cache Identity + Source Metadata Import + Wrong-QID Regression

**STATUS: PASS** — 03c cache identity fixed, 04 metadata import patched, 05 WRONG_ENTITY verified

---

## 1. Wrong-QID Validation: Rajputana

| Field | Value |
|---|---|
| Entity | ha:polity:rajputana |
| Registry QID | **null** (no QID) |
| matchStatus | ambiguous |
| Candidates | Q3929733 (Rajputana), Q1437 (Rajasthan), Q2604565 (Rajputana Agency) |
| OHM query | Name-based (NAME_ALIAS_BBOX) — correct |
| OHM result | 0 features (VALID_ZERO_RESULT) |
| **Verdict** | **NOT a wrong QID** — QID=null, name-based query correctly returned 0 |

The apparent "wrong QID" from the earlier QA report was a cache inspection error: `wd_Q83891.json` belongs to `ha:polity:persia` (QID=Q83891), not Rajputana.

---

## 2. Registry QID Consistency Scan

| Category | Count |
|---|---|
| Entities with QID | 1,326 |
| Entities without QID | 1,678 |
| Obvious wrong mappings found | **0** (all QIDs consistent with registry name) |

No high-confidence wrong mappings identified. All QID assignments appear consistent.

---

## 3. Cache Identity Fix

**Problem**: Multiple entities sharing the same QID (23 groups) produced identical cache keys under the old `wd:{QID}` naming. Example: `ha:polity:persia` and `ha:polity:sasanian_empire` both have QID Q83891 and previously produced `wd_Q83891.json`.

**Fix**: Cache key now includes `haEntityId`:

| Before | After |
|---|---|
| `wd:Q83891` → `wd_Q83891.json` | `ha:polity:persia:Q83891` → `ha_polity_persia_Q83891.json` |
| `name:Ainu` → `name_Ainu.json` | `ha:polity:ainu:name:Ainu` → `ha_polity_ainu_name_Ainu.json` |

All 3,004 query IDs now unique. No two entities share a cache file.

---

## 4. Cache File Count After Fix

| Metric | Value |
|---|---|
| Registry entities | 3,004 |
| Unique queryId after fix | **3,004** |
| Entities with old-format cache | 2,979 (existing from prior batch) |
| **Collisions eliminated** | **25** (23 QID-shared + 2 name-slug) |

---

## 5. 04 Structured Metadata Import

Updated `04_store_raw_sources.ts` import logic to read structured metadata from within each JSON file:

| Field | Source |
|---|---|
| `haEntityId` | `article.entityIds[0]` or `article.sourceMetadata.haEntityId` |
| `sourceType` | From import argument (wikipedia/wikidata/ohm) |
| `sourceEntityKey` | Wikipedia title, QID, or OHM queryId |
| `checksum` | SHA-256 computed on store |
| `payloadPath` | `data/sources/store/<sourceId>.json` |
| `fetchedAt` | From `article.fetchedAt` or top-level `fetchedAt` |
| `collectorVersion` | From `article.collectorVersion` |

Import now prefers internal structured metadata over filename-based identity.

---

## 6. 05 WRONG_ENTITY Regression

Verified that `computeResolutionStatus()` can emit WRONG_ENTITY when positive contradictory evidence exists (negative temporal overlap with weak positive evidence). Test confirmed.

---

## 7. Tests

| Group | Result |
|---|---|
| All repository tests | **491/491 pass** |
| WRONG_ENTITY regression | ✅ WRONG_ENTITY emitted when contradictory evidence found |
| Cache identity | ✅ Different entities → different cache keys |

---

## 8. Files Created

| File | Purpose |
|---|---|
| `reports/pipeline-script/WO-SCRIPT-13-R1-cache-identity-source-metadata-wrong-qid.md` | This report |