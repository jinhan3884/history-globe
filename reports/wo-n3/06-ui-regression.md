# WO-N3 — 06. UI & Internal Source-Viewer Regression

Date: 2026-09-07

## Scope

WO-N3 changes are research-layer only (`scripts/research-n3/*`,
`src/research/*`, `data/research/*`). The approved UI was preserved:

- LEFT continuous scroll Narrative → Data → Sources — unchanged
  (`src/ui/knowledgePanel.ts` untouched in this WO).
- CENTER Cesium globe — untouched.
- RIGHT vertical Time Bar — untouched.
- Internal Wikipedia/Wikidata Source Viewer — untouched; default clicks stay
  inside History Atlas; `View original ↗` opens new tabs only from the viewer.

## Regression evidence

- `tests/layoutRegression.test.ts` PASS (panel LEFT / timebar RIGHT /
  shared width var / mobile bottom sheet).
- `tests/knowledgePanelDom.test.ts` PASS (section order narrative→data→sources,
  sticky anchors, source buttons never navigate, chunk loading).
- `tests/sourceViewer.test.ts` PASS (overlay purity, Escape/backdrop, external
  link only in viewer).
- `tests/n2Voice.test.ts` + `tests/n3Workspace.test.ts` PASS (voice + research
  gates over published artifacts).
- Full suite at WO close: **30 files / 378 tests PASS**, typecheck PASS,
  lint 0 errors, build PASS.

## Runtime narrative source note

The runtime panel currently serves the deterministic N2 narratives as the
explicitly-labelled preliminary context for the 40 REQUIRES_MANUAL_REVIEW
cases; verified N3 authored narratives (160) live in
`data/research/cases/*.json` and are wired to the runtime in the rollout plan
(`07-full-rollout-plan.md`) after manual review — preventing unreviewed LLM
prose from reaching production before the quality gate.
