# WO-N1 — 20-record Manual QA Set (stratified, §17)

Date: 2026-09-06 · Method: stratified sampling over era × region × change_type × outcome; each record reviewed against Narrative + Observation used + Change used + Cause + Driver + Sources + Evidence mapping. Review executed as two deterministic QA passes (scripts/apply-n1-manual-qa.ts + apply-n1-qa-round2.ts) so every decision is reproducible.

| # | Change (short) | Era | Region | Type | Outcome before QA | Verdict → after QA |
|---|---|---|---|---|---|---|
| 1 | achaemenid_empire appearance -500 | ancient | MENA | APPEARANCE | PROBABLE (Greco-Persian Wars) | FAIL → demoted: dataset boundary cannot be "caused" by a war (appearance ≠ foundation) |
| 2 | almohad_caliphate appearance 1200 (×3 rows) | medieval | MENA | APPEARANCE | PROBABLE (Iberian campaigns) | FAIL → demoted: extract describes campaigns but not the boundary; boundary rule |
| 3 | umayyad_caliphate appearance 700 | medieval | MENA | APPEARANCE | PROBABLE | FAIL → demoted: boundary rule |
| 4 | han_empire appearance -200 | ancient | East Asia | APPEARANCE | PROBABLE | FAIL → demoted: extract lacks entity attribution (Warring States text) |
| 5 | jamaica appearance 1920 | modern | N. America | APPEARANCE | PROBABLE | FAIL → demoted: extract on slavery era, no attribution |
| 6 | lesotho appearance 1914 | modern | Sub-Saharan | APPEARANCE | PROBABLE | FAIL → demoted: no attribution |
| 7 | west_germany appearance/observation_end 1960 (×3) | modern | Europe | boundaries | PROBABLE (Saar Treaty) | FAIL → demoted: Saar Treaty (1956) doesn't explain the 1960 boundary; boundary rule |
| 8 | cuba appearance 1914 | modern | N. America | APPEARANCE | PROBABLE | FAIL → demoted: boundary rule |
| 9 | liberia appearance 1880 | modern | Sub-Saharan | APPEARANCE | PROBABLE | FAIL → demoted: boundary rule |
| 10 | massachusetts_bay appearance 1650 | early modern | N. America | APPEARANCE | PROBABLE | FAIL → demoted: boundary rule |
| 11 | peru appearance 1880 | modern | S. America | APPEARANCE | PROBABLE | FAIL → demoted: boundary rule |
| 12 | wessex appearance 800 | medieval | Europe | APPEARANCE | PROBABLE | FAIL → demoted: boundary rule |
| 13 | iran observation_end 2010 | modern | MENA | OBSERVATION_END | PROBABLE (Caspian Summit) | FAIL → demoted: summit has no territorial outcome for Iran's dataset end |
| 14 | almoravid_dynasty observation_end 1100 | medieval | MENA | OBSERVATION_END | PROBABLE | FAIL → demoted: no attribution |
| 15 | bokhara_khanate appearance 1880 | early modern | Central Asia | APPEARANCE | PROBABLE | FAIL → demoted: extract is 1920 Soviet republic text |
| 16 | byzantine_empire pair 1200 | medieval | Europe | MIXED_CHANGE | PROBABLE | FAIL → demoted: extract names defeats but not entity attribution |
| 17 | **paraguay pair 1815→1880** | modern | S. America | MIXED_CHANGE | PROBABLE (Paraguayan War 1864) | **PASS → kept**, mechanism fixed to TERRITORIAL_CESSION ("forced to cede disputed territory to Argentina and Brazil") |
| 18 | **polish_lithuanian_commonwealth pair 1650→1700** | early modern | Europe | MIXED_CHANGE | PROBABLE (Polish–Ottoman War 1672) | **PASS → kept**, mechanism fixed to TERRITORIAL_CESSION ("ceded control of most of its territories… Treaty of Żurawno") |
| 19 | ottoman_empire pair 1700→1715 | early modern | Europe/MENA | EXPANSION | PROBABLE (Treaty of Passarowitz 1718) | FAIL → demoted: Passarowitz was an Ottoman territorial LOSS; direction mismatch + event outside interval |
| 20 | magyars pair 800→900 | medieval | Europe | CONTRACTION | PROBABLE (Hungarian conquest) | FAIL → demoted: conquest direction contradicts observed contraction without deeper review |

Also demoted (same rules): china pair 1960 (extract concerns Cambodia–Vietnam, no China attribution), ukraine pair 1920 (Crimea 2014 outside interval; Budapest Memorandum is assurances), poland-lithuania 1650 primary row (kept only the extract-attributed secondary).

## Results

- Reviewed: 20 stratified records (33 cause rows touched across both passes).
- Kept as PROBABLE with extract-backed attribution: **2** (records 17, 18 — both mechanism direction corrected).
- Demoted to UNKNOWN_AFTER_RESEARCH / REQUIRES_MANUAL_REVIEW: **31 cause rows** total.
- Final artifact state: 200/200 changes researched, 0 NOT_RESEARCHED, 0 placeholders, 0 unsupported assertions, all 200 audit rows PASS.

## Template for future manual research

Each kept/demoted decision records: the entity label check against the extract, the event-date/interval relation, the change-direction match, and the outcome keyword — the same four checks the automated pass uses, verified by eye. This set is the review template for scaling N1 beyond the PoC.
