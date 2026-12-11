# WO-C1 Semantic Safety Report

Date: 2026-09-06

## Hard rules and how they are enforced

| Rule | Enforcement |
|---|---|
| temporal overlap ≠ causation | K3 `OVERLAPS_TEMPORAL_CHANGE` associations are never imported as cause evidence; no `change_causes` row was created from an association. Panel renders "Overlap ratio" as a metric only. |
| territorial gain/loss ≠ proof of war | EXPANSION/CONTRACTION/MIXED_CHANGE changes received **no** cause rows from the automated pass (40 sampled; tests assert absence). |
| APPEARANCE ≠ FOUNDATION | Narrative generator emits "dataset boundary, not necessarily a founding date"; panel labels "Dataset boundary (appearance)". Tests assert no founding claim wording. P571 (inception) was never used as a cause. |
| OBSERVATION_END ≠ DISSOLUTION | Narrative: "not by itself a dissolution claim". DISSOLUTION cause type assigned **only** under rule A (Wikidata P576 dissolution year exactly equals the observation-end year) — 0 such matches in the PoC. |
| CONFIRMED requires direct source support | Automated pass never emits CONFIRMED (test-enforced). The CONFIRMED⇒SUPPORTS_CAUSE-evidence invariant is tested for future manual research. |
| UNKNOWN is a valid completed state | 160/160 researched causes are UNKNOWN with explicit research_status; narratives use the WO §5.2 unknown pattern; panel renders "Cause: Unknown — no reliable direct cause found yet." |
| No fabricated events | No WAR/BATTLE/TREATY events were created. K3 events reused as-is. |
| Narrative only from linked records | `buildNarrative` consumes only Change/Observation/Entity/Cause/SourceEvidence fields; tests verify generated_from ids and that UNKNOWN narratives introduce no events. |
| Do not upgrade uncertain geometry | `derivation_allowed` copies the validation eligibility gate (BLOCKED ⇒ false); no geometry was repaired or upgraded in this WO. |

## Deliberate conservative decisions

1. **Rule A strictness**: a Wikidata P576 year that *precedes* the last observed slice contradicts the dataset; one that *follows* it does not explain the observation end. Only exact-year equality would support DISSOLUTION, and no sampled change matched. We preferred 0 DISSOLUTION causes over loosening the rule.
2. **Succession claims (P1365/P1366)** recorded as BACKGROUND_ONLY evidence with REQUIRES_MANUAL_REVIEW — the claims prove state succession exists, not which mechanism produced a specific measured change.
3. **No Wikipedia prose mining**: article text was not pattern-matched for causes in the automated pass; unsourced prose is not treated as authority (WO §4.2).

## Violations found: none

All checks pass over the shipped artifacts (`tests/changeCause.test.ts`, `tests/knowledgePanelSemantics.test.ts`).
