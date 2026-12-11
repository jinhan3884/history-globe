# WO-C1-HF1 Implementation Report — Narrative Enrichment & Placeholder Elimination v0.1

Date: 2026-09-06 · Work order: `2026-09-06() Project_Alexandria_OMP_WO-C1-HF1_Narrative_Enrichment_v0.1.md`

```text
WO-C1-HF1 STATUS: PASS
```

## 1. Root cause of placeholder Narratives

WO-C1 generated narratives **only** for changes with a researched cause row
(160 of 200 PoC changes; 0 of the other 11,470). The panel rendered a fixed
placeholder ("Narrative for this change is not yet researched.") whenever no
bundle narrative existed. Architecture error: Narrative was treated as a
research-output flag instead of a rendering of the best currently available
knowledge (Observation + Change + verified Cause/Event when present).

## 2. Narrative architecture implemented

Deterministic, source-bounded composition (no LLM/RAG introduced):

```text
Change → Observations → Change metrics → Cause/Event (if supported)
       → SourceEvidence (if available) → NarrativeRecord → renderer
```

- `src/changeCause/narrative.ts` now emits **every** displayable valid change
  with modes per WO §3: `CAUSE_SUPPORTED` (CONFIRMED, or PROBABLE **with**
  SUPPORTS_CAUSE evidence — qualified wording), `CHANGE_ONLY` (Observation +
  Change + explicit uncertainty per research status), `DISPUTED_CAUSE`.
- NarrativeRecord gains `narrative_mode`, `cause_status`, `research_status`.
- Region labels (Level A "reliably computable affected region") are computed
  from observation centroids into `changes.affected_region_label`
  (`src/changeCause/region.ts`, shared by DB build and PoC sampler).
- STABLE changes are narrated too ("remains broadly stable").
- Level B/C sentences only from Cause/Event/Evidence records; PROBABLE uses
  "Available evidence indicates … has not been human-verified"; DISPUTED
  makes no definitive causal claim.

## 3. Total displayable Change count

11,670 (all K2 changes: APPEARANCE 2,871 · OBSERVATION_END 2,871 ·
STABLE 4,929 · MIXED_CHANGE 545 · CONTRACTION 273 · EXPANSION 181).

## 4. Narrative coverage before → after

- PoC 200: 160 → **200 (100%)**.
- All displayable changes: 160 → **11,670 (100.0%)**.
- User-facing placeholder count: **0** (hard-fail tests over the artifact,
  the bundle, the entity chunks, and the render path).

## 5. Narrative mode counts

```text
CAUSE_SUPPORTED      0   (PoC produced 0 PROBABLE/CONFIRMED causes)
CHANGE_ONLY     11,670
DISPUTED_CAUSE       0
source-evidence-backed 18 (BACKGROUND_ONLY succession claims, REQUIRES_MANUAL_REVIEW)
REQUIRES_REVIEW narratives 18
placeholder count     0
```

## 6. 200-change PoC results

Kept intact (WO §6): 160 cause rows (all UNKNOWN), 18 evidence rows,
18 REQUIRES_MANUAL_REVIEW. All 200 re-narrated; the 40 previously
not-researched sampled changes now carry CHANGE_ONLY narratives
("The direct cause of this transition has not yet been researched."), the
160 researched ones the searched-outcome ending, the 18 succession-linked
ones the manual-review caveat.

## 7. Cause-status wording validation

- CONFIRMED → factual sentence (`records a documented direct cause: …`).
- PROBABLE → qualified (`Available evidence indicates a probable direct
  cause … source-supported but has not been human-verified`).
- UNKNOWN/NOT_RESEARCHED → uncertainty endings per research status
  (§3.B wording verbatim).
- DISPUTED → "Sources disagree … no definitive causal claim".
Unit-tested (changeCause.test.ts, knowledgePanelSemantics.test.ts).

## 8. Unsupported-causality audit

0 unsupported assertions. No temporal-overlap causation, no expansion=conquest
or contraction=defeat wording, no APPEARANCE→FOUNDATION, no
OBSERVATION_END→DISSOLUTION (regression tests retained + extended). Cause
lines in the UI are suppressed for dataset boundaries and for unresearched
changes (only searched-but-unknown changes show the explicit "Cause: Unknown"
badge, which asserts the absence of a cause, not a cause).

## 9. Source/provenance traceability

Every NarrativeRecord carries `generated_from_record_ids` (change,
observation(s), cause, evidence ids) + `source_evidence_ids`; word counts and
verification status included. Runtime delivery: per-entity chunks
(`data/change-cause/narratives/<slug>.json`, 2,871 files, lazy per-entity
fetch, cached; failed fetches evicted for retry) + the PoC bundle. CHANGE_ONLY
narratives surface entity-level Wikipedia/Wikidata in Sources without any
cause-proof implication (buttons, not causal wording).

## 10. UI regression results

- Panel LEFT · globe CENTER · time bar RIGHT · continuous Narrative → Data →
  Sources: unchanged; mobile bottom-sheet no-overlap contract intact.
- Research status now shows in DATA → CAUSE group per WO §8
  (`Type UNKNOWN / Status UNKNOWN / Research status NOT_RESEARCHED`) instead
  of a bare "Not researched" placeholder row.
- Internal Wikipedia/Wikidata viewer regression: verified (overlay opens in
  place, URL unchanged, external link only inside viewer).
- Browser smoke (dev server): PoC entity (Almohad Caliphate) unchanged;
  non-PoC entity (Ottoman Empire, 15 changes) renders CHANGE_ONLY narratives
  from chunks; zero placeholder strings on desktop + 390×844.

## 11. Test/typecheck/lint/build results

```text
unit + integration tests  334/334 PASS (27 files; +8 HF1 tests incl.
                          forbidden-placeholder hard-fail, mode consistency,
                          100% coverage, UNKNOWN/PROBABLE/DISPUTED wording)
typecheck                 PASS
lint                      0 errors
build                     PASS (chunk glob added to vite static copy)
browser smoke             PASS
```

## 12. Representative Narratives

- **CHANGE_ONLY / NOT_RESEARCHED** (Ottoman Empire, tchange:appearance):
  "The atlas first observes Ottoman Empire in 1400 CE; this is a dataset
  boundary, not necessarily a founding date. … The direct cause of this
  transition has not yet been researched."
- **searched-but-UNKNOWN** (Almohad Caliphate, appearance, REQUIRES_MANUAL_REVIEW):
  "… A possible state-succession link exists in the sources, but it has not
  been verified; the Cause field therefore remains UNKNOWN pending manual review."
- **CHANGE_ONLY measured** (Ottoman Empire, mixed change 1400→1492):
  "Between 1400 CE and 1492 CE, Ottoman Empire both expanded and contracted
  in different areas. The atlas measures … not a gradual or inferred shift."
- **PROBABLE / DISPUTED**: none exist in the dataset (0 causes beyond
  UNKNOWN); wording is unit-tested with synthetic records.

## 13. Files changed

`src/changeCause/{types,narrative,region,service}.ts`, `src/ui/knowledgePanel.ts`,
`scripts/{build-change-cause-db,build-narratives,build-ui-bundle,sample-poc-changes}.ts`,
`vite.config.ts` (chunk glob), `tests/changeCause.test.ts`,
`tests/knowledgePanelSemantics.test.ts`, `tests/knowledgePanelDom.test.ts`,
`tests/helpers/forbiddenPlaceholders.ts` (new), data artifacts regenerated,
`PLAN.md`, `docs/DECISION_LOG.md`, `docs/DAILY_LOG.md`.

## 14. Known limitations

1. All narratives are currently CHANGE_ONLY — genuine CAUSE_SUPPORTED text
   requires the cause research to progress beyond automated UNKNOWN (WO-C1
   §15 recommendation stands).
2. Region labels are approximate centroid buckets (display-level only).
3. The 11,670-record narratives.json (~10 MB) is a repo artifact only; the
   browser loads per-entity chunks (~1–15 KB per entity), so no runtime
   payload regression.
4. UNKNOWN endings differ by research status but never claim a cause; once
   manual review of the 18 succession rows completes, those narratives will
   upgrade to richer wording via a rebuild only.
