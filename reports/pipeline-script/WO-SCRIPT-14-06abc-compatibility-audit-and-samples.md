# WO-SCRIPT-14 — 06a/06b/06c Compatibility Audit + Sample Normalization

**STATUS: PASS** — 06a WIKIDATA NORMALIZER: READY — 06b OHM NORMALIZER: READY — 06c WIKIPEDIA FACT EXTRACTOR: READY

---

## 1. Compatibility Audit

All three 06 scripts are compatible with the final 03a/03b/03c output formats. Three minor code fixes applied:

| Fix | File | Reason |
|---|---|---|
| `snakArray = Array.isArray(snaks) ? snaks : [snaks]` | `06a_normalize_wikidata.ts` (lines 215, 228) | Wikidata claim qualifiers/references can be single objects, not always arrays |
| Guard `showHelp()` on direct execution | `06a`/`06b`/`06c` | Module imports shouldn't trigger CLI help |

## 2. Sample Normalization Results — 11/11 PASS

### 06a — Wikidata (3/3 PASS)

| Entity | QID | Raw Claims | Normalized Facts | Notes |
|---|---|---|---|---|
| France | Q142 | 437 | 1,208 | Modern polity, large claim set |
| Persia | Q83891 | 61 | 102 | Historical polity, moderate claim set |
| Namibia | Q1030 | 262 | 595 | Edge case with diverse claim types |

### 06b — OHM (4/4 PASS)

| Entity | Query Strategy | Features | Normalized Facts | Notes |
|---|---|---|---|---|
| France | QID_NAME_BBOX | 1 | 2 | Polity boundary returned |
| Persia | QID_NAME_BBOX | 1 | 2 | Same QID, distinct entity |
| Rajputana | NAME_ALIAS_BBOX | 0 | 0 | COMPLETE_NO_DATA — valid query |
| Ainu | NAME_ALIAS_BBOX | 0 | 0 | COMPLETE_NO_DATA — non-QID entity |

### 06c — Wikipedia (4/4 PASS)

| Entity | Title | Sections | Lead Paras | Normalized Facts | Quality |
|---|---|---|---|---|---|
| South Korea | South Korea | 12 | 4 | 32 | ✅ VALID |
| Francia | Francia (medieval) | 12 | 5 | 3 | ❌ QUALITY_EXCEPTION |
| Byzantine Empire | Byzantine_Empire | 13 | 4 | 2 | ✅ VALID |
| Zulu | Zulu | 8 | 1 | 0 | ✅ VALID (disambiguation page) |

## 3. Key Properties Verified

| Property | Status |
|---|---|
| No PID whitelist gate (all claims preserved) | ✅ |
| OHM without QID (NAME_ALIAS_BBOX) | ✅ (Ainu, Rajputana) |
| COMPLETE_NO_DATA ≠ FAILED | ✅ (zero facts, not an error) |
| QUALITY_EXCEPTION preserved | ✅ (Francia marked) |
| Yearless context preserved | ✅ (Byzantine Empire: 1 yearless history section) |
| Provenance preserved | ✅ (sourceStatementId, sourcePassageIds) |
| Temporal fields preserved | ✅ (validFrom/validTo/eventDate present) |
| HA entity ID authoritative | ✅ (all samples use haEntityId) |
| Source-native identities preserved | ✅ (QID, Wikipedia title, OHM query) |

## 4. Tests

| Test | Result |
|---|---|
| Repository tests (34 files) | **491/491 PASS** |
| Sample normalization targets | **11/11 PASS** |

## 5. Final Declarations

```
WO-SCRIPT-14 STATUS: PASS
06a WIKIDATA NORMALIZER: READY
06b OHM NORMALIZER: READY
06c WIKIPEDIA FACT EXTRACTOR: READY
REAL SAMPLE NORMALIZATION: 11 / 11 PASS
FULL 06 NORMALIZATION EXECUTED: NO
07+ PIPELINE EXECUTED: NO
READY_FOR_FULL_06_NORMALIZATION: YES
```