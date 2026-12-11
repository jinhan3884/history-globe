# WO-SCRIPT-14 — 06a/06b/06c Compatibility Audit

**STATUS: PASS** — 06a/06b/06c READY for sample normalization

---

## 1. Compatibility Summary

| Script | Input Source | Input Format | Output Format | Compatible |
|---|---|---|---|---|
| 06a | 03b Wikidata cache | `WikidataEntitySnapshot` (QID, labels, claims, sitelinks) | `HistoricalFact[]` | ✅ |
| 06b | 03c OHM cache | `OhmFeature[]` (features, tags, geometry, dates) | `HistoricalFact[]` (OHM spatial facts) | ✅ |
| 06c | 03a Wikipedia cache | `WikipediaArticle` (sections, paragraphs, lead, metrics) | `HistoricalFact[]` (section-based extraction) | ✅ |

## 2. Schema Match Verification

| 03b Output Field | 06a Expected Field | Match |
|---|---|---|
| `snapshot.qid` | `entityQid` parameter | ✅ |
| `snapshot.labels` | `extractLabels()` | ✅ |
| `snapshot.claims` (Record<pid, claim[]>) | `normalizeClaim()` iterates | ✅ |
| `snapshot.sitelinks` | preserved in output | ✅ |

| 03c Output Field | 06b Expected Field | Match |
|---|---|---|
| `features[].type` | `type` | ✅ |
| `features[].tags` | `tags` | ✅ |
| `features[].startDate` / `endDate` | `start_date` / `end_date` | ✅ |
| `features[].wikidataId` | `wikidata` tag | ✅ |

| 03a Output Field | 06c Expected Field | Match |
|---|---|---|
| `article.sections` | `WikipediaSection[]` | ✅ |
| `article.lead` | `lead` | ✅ |
| `article.sections[i].paragraphs` | paragraph extraction | ✅ |
| `article.metrics` | quality metrics | ✅ |

## 3. Key Design Properties

| Property | 06a | 06b | 06c |
|---|---|---|---|
| No PID whitelist gate | ✅ (all claims preserved) | ✅ (no tag filter) | ✅ (full sections) |
| QID optional | N/A | ✅ (non-QID OHM works) | ✅ (Wikipedia title-based) |
| Source provenance preserved | ✅ | ✅ | ✅ |
| HA entity ID preserved | ✅ | ✅ | ✅ |
| Temporal info preserved | ✅ (qualifier parsing) | ✅ (start/end dates) | ✅ (section context) |
| No second-source gate | ✅ | ✅ | ✅ |
| LLM/OpenRouter | 0 | 0 | 0 (deterministic path only) |

## 4. Sample Normalization Ready

| Source | Entity | Cache File | 06 Function | Ready |
|---|---|---|---|---|
| Wikidata | France (Q142) | `data/sources/wikidata/Q142.json` (437 claims) | `normalizeEntityClaims()` | ✅ |
| Wikidata | Persia (Q83891) | `data/sources/wikidata/Q83891.json` | `normalizeEntityClaims()` | ✅ |
| OHM | France (Q142) | `data/sources/ohm/wd_Q142.json` | `normalizeOhmFeature()` | ✅ |
| OHM | Ainu (non-QID) | name-based (COMPLETE_NO_DATA) | `normalizeOhmFeature()` | ✅ |
| Wikipedia | South Korea | `data/sources/wikipedia/South_Korea.json` | `extractFactsDeterministic()` | ✅ |
| Wikipedia | France | `data/sources/wikipedia/France.json` | `extractFactsDeterministic()` | ✅ |

## 5. Pipeline Compatibility

```
03a → 06c: WikipediaArticle → HistoricalFact[]   ✅
03b → 06a: WikidataEntitySnapshot → HistoricalFact[]   ✅
03c → 06b: OhmFeature[] → HistoricalFact[]   ✅
```

All three source-normalization paths are compatible with the final collected data formats. No schema mismatch found.

---

06a/06b/06c STATUS: **READY**
READY_FOR_SAMPLE_NORMALIZATION_EXECUTION: **YES**