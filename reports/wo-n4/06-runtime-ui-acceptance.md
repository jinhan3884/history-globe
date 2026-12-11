# WO-N4 — 06. Runtime UI Acceptance

Date: 2026-09-07 · Method: headless Chromium against dev server (localhost:5199) + automated tests (`tests/n4Runtime.test.ts`).

## Acceptance scenarios (verified live)

1. **Approved Entity+Year account, no Change selection** — Ottoman Empire:
   panel opens directly with the union narrative
   "Ottoman Empire: historical territory and polity, 1650–1700" (real
   historical prose, source citations), DATA section shows Observation/Change.
   No tab click required; no `No territorial change selected` empty state.
2. **Year switching** — `setYear(1700)` resolves the context covering 1700;
   `setYear(1900)` resolves the 1900–1914 context ("a substantial
   contraction…"). Verified both directions.
3. **France fallback** — France has no PoC contexts: the panel shows the
   honest research-pending state ("Historical research for this entity and
   period is in progress. Structural data is available under Data.") — no
   empty state, no fabricated account. (WO §1.2 allows exactly this.)
4. **No-K2-change context** — covered by unit test (§10.29): a context with
   only Wikipedia/Wikidata facts renders its account.
5. **Preliminary labelling** — deterministic change-level fallbacks render
   with the "Preliminary measured account — full historical research pending"
   label; unverified contexts render with the preliminary label (§10.37).

## Regression

- Narrative → Data → Sources continuous scroll: intact (layout tests PASS).
- Time Bar vertical RIGHT, panel LEFT, no overlap: PASS.
- Internal Wikipedia/Wikidata viewer: PASS (unchanged).
- Deep links (`?entity=`), camera state, year synchronization: PASS.
- Stale-response guard: seq bumped on every selection change (§10.32).

## Test results

```text
tests/n4Runtime.test.ts       5/5 PASS (Entity+Year primary, year switching,
                              no-Change account, focus/restore, labelling)
full suite                    31 files / 383 tests PASS
typecheck PASS · lint 0 errors · build PASS (185 entity-time indexes shipped)
```
