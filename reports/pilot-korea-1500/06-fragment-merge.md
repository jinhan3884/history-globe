# 06 — Unnamed fragment merge (Korea-1500 repair)

Follow-up to the Korea-1500 pilot: a click on Seoul resolved to an **unnamed**
polygon drawn above the named `Korea` feature, so the knowledge panel showed
its neutral fallback. This pass repairs the fragment deterministically, reports
every decision, and measures what the same rule would do dataset-wide.

## Command

```
npx tsx scripts/repair-unnamed-fragments.ts --file data/world_1500.geojson            # dry run + decision table + dataset-wide scan
npx tsx scripts/repair-unnamed-fragments.ts --file data/world_1500.geojson --write   # apply
```

`--min-overlap <fraction>` overrides the threshold (default `0.5`);
`--report <path>` writes the machine-readable decision report
(`reports/pilot-korea-1500/06-fragment-merge.json`). Dry run never writes a
dataset file.

## The rule (`src/geojson/unnamedFragments.ts`)

- A **fragment** is a feature whose `NAME` is absent, `null`, or blank after
  trimming. Every other feature is a potential **parent**.
- For each fragment the named feature with the **largest polygon overlap area**
  (`polygon-clipping` intersection, computed only after a bbox reject) is the
  candidate parent.
- **Merge** when `overlapArea / fragmentArea >= minFragmentOverlap` (default
  `0.5`), otherwise **skip** (`insufficient-overlap`).
- **Skip `ambiguous`** when a second named feature overlaps the fragment by
  more than half of the best parent's overlap — two candidate parents make a
  silent union unsafe.
- **Skip `no-parent`** when nothing named overlaps.
- On merge the fragment is unioned into the parent and dropped from the output.
  The parent keeps **all** of its original properties and gains
  `MERGED_FRAGMENT_INDICES` (original indices) and
  `MERGED_FRAGMENT_PROPERTIES` (the fragments' original `properties` objects,
  verbatim by reference).

Every decision row carries source index, parent index/name, fragment area,
best overlap area, overlap fraction and the ranked candidate list, so a report
is reproducible from the same input. The function is pure; the input is never
mutated.

## 1500 decisions

`227` features in → `225` out. Merged **2**, skipped **84** (`no-parent` 84;
`ambiguous` 0, `insufficient-overlap` 0).

| source | action | parent | fragment area | overlap area | fraction | candidates |
| -----: | :----- | :----- | ------------: | -----------: | -------: | ---------: |
| 188 | merge | 2 Taiwan | 3.191 | 2.598 | 81.4% | 1 |
| 190 | **merge** | 66 **Korea** | 9.841 | 8.700 | 88.4% | 1 |

Index 190 is the southern-peninsula fragment that shadowed Korea. Index 188 is a
second unnamed fragment over Taiwan that the same rule merges; it is reported
here because the rule cannot distinguish it, but it was not the target of the
Korea workorder.

Full per-decision rows (all 86 fragments, including the 84 `no-parent` skips)
are in `reports/pilot-korea-1500/06-fragment-merge.json`:

| source | reason | parent | frag | overlap | frac | cand |
| -----: | :----- | :----- | ---: | ------: | ---: | ---: |
| 3 | no-parent | — | 8.739 | 0.000 | 0.0% | 0 |
| 4 | no-parent | — | 0.046 | 0.000 | 0.0% | 0 |
| 5 | no-parent | — | 6.075 | 0.000 | 0.0% | 0 |
| 7 | no-parent | — | 0.678 | 0.000 | 0.0% | 0 |
| 8 | no-parent | — | 0.769 | 0.000 | 0.0% | 0 |
| 16 | no-parent | — | 0.399 | 0.000 | 0.0% | 0 |
| 17 | no-parent | — | 20.700 | 0.000 | 0.0% | 0 |
| 26 | no-parent | — | 2.561 | 0.000 | 0.0% | 0 |
| 27 | no-parent | — | 7.780 | 0.000 | 0.0% | 0 |
| 42 | no-parent | — | 0.001 | 0.000 | 0.0% | 0 |
| 54 | no-parent | — | 29.391 | 0.000 | 0.0% | 0 |
| 82 | no-parent | — | 649.199 | 0.000 | 0.0% | 0 |
| 85 | no-parent | — | 0.152 | 0.000 | 0.0% | 0 |
| 87 | no-parent | — | 0.227 | 0.000 | 0.0% | 0 |
| 88 | no-parent | — | 0.578 | 0.000 | 0.0% | 0 |
| 89 | no-parent | — | 0.104 | 0.000 | 0.0% | 0 |
| 90 | no-parent | — | 0.691 | 0.000 | 0.0% | 0 |
| 91 | no-parent | — | 0.354 | 0.000 | 0.0% | 0 |
| 92 | no-parent | — | 0.928 | 0.000 | 0.0% | 0 |
| 93 | no-parent | — | 0.577 | 0.000 | 0.0% | 0 |
| 94 | no-parent | — | 18.396 | 0.000 | 0.0% | 0 |
| 96 | no-parent | — | 85.046 | 0.000 | 0.0% | 0 |
| 97 | no-parent | — | 1.368 | 0.000 | 0.0% | 0 |
| 98 | no-parent | — | 1.822 | 0.000 | 0.0% | 0 |
| 99 | no-parent | — | 0.759 | 0.000 | 0.0% | 0 |
| 100 | no-parent | — | 21.315 | 0.000 | 0.0% | 0 |
| 101 | no-parent | — | 4.844 | 0.000 | 0.0% | 0 |
| 102 | no-parent | — | 4.456 | 0.000 | 0.0% | 0 |
| 103 | no-parent | — | 16.775 | 0.000 | 0.0% | 0 |
| 116 | no-parent | — | 68.782 | 0.000 | 0.0% | 0 |
| 122 | no-parent | — | 182.038 | 0.000 | 0.0% | 0 |
| 123 | no-parent | — | 1.256 | 0.000 | 0.0% | 0 |
| 124 | no-parent | — | 0.064 | 0.000 | 0.0% | 0 |
| 125 | no-parent | — | 0.034 | 0.000 | 0.0% | 0 |
| 126 | no-parent | — | 0.097 | 0.000 | 0.0% | 0 |
| 127 | no-parent | — | 0.010 | 0.000 | 0.0% | 0 |
| 128 | no-parent | — | 0.008 | 0.000 | 0.0% | 0 |
| 129 | no-parent | — | 0.025 | 0.000 | 0.0% | 0 |
| 130 | no-parent | — | 0.053 | 0.000 | 0.0% | 0 |
| 131 | no-parent | — | 0.033 | 0.000 | 0.0% | 0 |
| 132 | no-parent | — | 0.030 | 0.000 | 0.0% | 0 |
| 133 | no-parent | — | 0.145 | 0.000 | 0.0% | 0 |
| 134 | no-parent | — | 0.068 | 0.000 | 0.0% | 0 |
| 135 | no-parent | — | 0.005 | 0.000 | 0.0% | 0 |
| 136 | no-parent | — | 0.005 | 0.000 | 0.0% | 0 |
| 141 | no-parent | — | 0.017 | 0.000 | 0.0% | 0 |
| 157 | no-parent | — | 143.912 | 0.000 | 0.0% | 0 |
| 158 | no-parent | — | 39.347 | 0.000 | 0.0% | 0 |
| 159 | no-parent | — | 300.242 | 0.000 | 0.0% | 0 |
| 160 | no-parent | — | 0.054 | 0.000 | 0.0% | 0 |
| 161 | no-parent | — | 49.243 | 0.000 | 0.0% | 0 |
| 167 | no-parent | — | 773.960 | 0.000 | 0.0% | 0 |
| 168 | no-parent | — | 7.615 | 0.000 | 0.0% | 0 |
| 169 | no-parent | — | 0.003 | 0.000 | 0.0% | 0 |
| 171 | no-parent | — | 0.094 | 0.000 | 0.0% | 0 |
| 172 | no-parent | — | 0.070 | 0.000 | 0.0% | 0 |
| 173 | no-parent | — | 0.091 | 0.000 | 0.0% | 0 |
| 174 | no-parent | — | 0.055 | 0.000 | 0.0% | 0 |
| 175 | no-parent | — | 0.012 | 0.000 | 0.0% | 0 |
| 176 | no-parent | — | 0.045 | 0.000 | 0.0% | 0 |
| 177 | no-parent | — | 0.014 | 0.000 | 0.0% | 0 |
| 178 | no-parent | — | 0.054 | 0.000 | 0.0% | 0 |
| 179 | no-parent | — | 0.003 | 0.000 | 0.0% | 0 |
| 180 | no-parent | — | 0.003 | 0.000 | 0.0% | 0 |
| 181 | no-parent | — | 0.341 | 0.000 | 0.0% | 0 |
| 182 | no-parent | — | 0.086 | 0.000 | 0.0% | 0 |
| 183 | no-parent | — | 0.079 | 0.000 | 0.0% | 0 |
| 184 | no-parent | — | 0.001 | 0.000 | 0.0% | 0 |
| 185 | no-parent | — | 0.002 | 0.000 | 0.0% | 0 |
| 186 | no-parent | — | 0.048 | 0.000 | 0.0% | 0 |
| 187 | no-parent | — | 0.047 | 0.000 | 0.0% | 0 |
| 188 | merge | 2 Taiwan | 3.191 | 2.598 | 81.4% | 1 |
| 189 | no-parent | — | 0.043 | 0.000 | 0.0% | 0 |
| 190 | **merge** | 66 **Korea** | 9.841 | 8.700 | 88.4% | 1 |
| 191 | no-parent | — | 0.027 | 0.000 | 0.0% | 0 |
| 192 | no-parent | — | 0.016 | 0.000 | 0.0% | 0 |
| 193 | no-parent | — | 0.021 | 0.000 | 0.0% | 0 |
| 194 | no-parent | — | 0.114 | 0.000 | 0.0% | 0 |
| 195 | no-parent | — | 0.007 | 0.000 | 0.0% | 0 |
| 196 | no-parent | — | 0.023 | 0.000 | 0.0% | 0 |
| 197 | no-parent | — | 0.010 | 0.000 | 0.0% | 0 |
| 198 | no-parent | — | 0.005 | 0.000 | 0.0% | 0 |
| 199 | no-parent | — | 0.010 | 0.000 | 0.0% | 0 |
| 200 | no-parent | — | 0.002 | 0.000 | 0.0% | 0 |
| 216 | no-parent | — | 0.522 | 0.000 | 0.0% | 0 |
| 217 | no-parent | — | 0.000 | 0.000 | 0.0% | 0 |

## Dataset-wide dry run

The dry run scans every `data/world_*.geojson` slice (CE and BCE). **53 slices
scanned, 28 rule-clean merges in 21 slices.** Skip totals across the dataset:
`no-parent` 5781, `insufficient-overlap` 21, `ambiguous` 4. Two of the 28
merges are the 1500 slice's own (now applied), so **26 remain** if the rule is
rolled out to the rest.

| slice | merged | skipped |
| :---- | -----: | :------ |
| data/world_200.geojson | 1 | no-parent 138, ambiguous 1 |
| data/world_400.geojson | 1 | no-parent 141, ambiguous 1 |
| data/world_800.geojson | 2 | no-parent 95, insufficient-overlap 1 |
| data/world_1000.geojson | 1 | no-parent 85, insufficient-overlap 2 |
| data/world_1492.geojson | 1 | no-parent 581, insufficient-overlap 5 |
| data/world_1500.geojson | 2 | no-parent 84 |
| data/world_1600.geojson | 2 | no-parent 197 |
| data/world_1650.geojson | 1 | no-parent 175, insufficient-overlap 2 |
| data/world_1700.geojson | 1 | no-parent 177, insufficient-overlap 2 |
| data/world_1715.geojson | 2 | no-parent 147 |
| data/world_1783.geojson | 3 | no-parent 70, insufficient-overlap 1 |
| data/world_1800.geojson | 1 | no-parent 65 |
| data/world_1815.geojson | 1 | no-parent 106 |
| data/world_1938.geojson | 1 | no-parent 78 |
| data/world_1994.geojson | 1 | no-parent 42 |
| data/world_bc100.geojson | 1 | no-parent 94, insufficient-overlap 1 |
| data/world_bc300.geojson | 2 | no-parent 69 |
| data/world_bc700.geojson | 1 | no-parent 92 |
| data/world_bc1000.geojson | 1 | no-parent 91 |
| data/world_bc1500.geojson | 1 | no-parent 92 |
| data/world_bc2000.geojson | 1 | no-parent 98 |

None of the non-1500 files were written.

## Hashes and geometry

File content (sha256 of `data/world_1500.geojson`, serialized compact JSON):

| | sha256 |
| :-- | :----- |
| before | `b14b8c12c24abd4ba1f00bd620260bae7d9c96e4c3ca708ad1a706e9f7d16fe3` |
| after | `0e873773a04e0a77bf5c462b0fae92af24922396361abeeff243cef8263b61f0` |

Merged `Korea` feature (index 66):

| | geometry sha256 | bbox (minLon, minLat, maxLon, maxLat) |
| :-- | :-- | :-- |
| before | `bb9a0c86b9d3076cc98e212ab51c918b33d6d67030a16888824384271769fa50` | 124.693660, 34.269004, 129.641261, 41.655849 |
| after | `8cebfd1c7eea036ae499d7cd0b510813b5ebbd0a7025222a130906e17fb27abb` | 124.609711, 33.190269, 130.924133, 41.655849 |

After the merge the feature carries
`MERGED_FRAGMENT_INDICES: [190]` and `MERGED_FRAGMENT_PROPERTIES:
[{"NAME":null,"ABBREVN":null,"SUBJECTO":null,"BORDERPRECISION":1,"PARTOF":null}]`
alongside its original `NAME/ABBREVN/SUBJECTO/BORDERPRECISION/PARTOF`.

## Verification (offline)

`featuresContainingPoint` on the repaired slice, with the containing features'
`NAME`s:

| point | hits | names |
| :---- | :--- | :---- |
| Seoul `[126.978, 37.566]` | 1 | `Korea` |
| Busan `[129.04, 35.11]` | 1 | `Korea` |
| Jeju `[126.5, 33.5]` | 1 | `Korea` |

All three return exactly one feature and it is named `Korea`; there is no
unnamed overlay left on top. Jeju is genuinely inside the merged polygon (the
fragment reached to 33.19°), so no island was forced.

A second pass over the repaired slice reports 84 decisions, **0 merges**, and
`mergeUnnamedFragments` returns a JSON-identical collection — the repair is
idempotent and deterministic.

## Deliberately not repaired

- **Other slices.** The dataset-wide scan found 28 candidate merges in 21
  files across CE and BCE slices; only `data/world_1500.geojson` was written.
  The remaining 26 are left as-is pending the follow-up decision.
- **Fragments without a named parent** (`no-parent`, 84 in 1500 / 5781
  dataset-wide). These are unnamed territories with no overlapping named
  feature; there is nothing to merge into.
- **Ambiguous fragments** (4 dataset-wide, 0 in 1500). Where two named
  features overlap a fragment by comparable amounts, the union target is not
  determinate, so the rule skips rather than guesses.
- **Below-threshold fragments** (`insufficient-overlap`, 21 dataset-wide, 0 in
  1500). Their best overlap is under `minFragmentOverlap` of the fragment, so
  a union would mostly extend the parent into unrelated territory.
- **The Taiwan merge at 1500 (index 188).** It is part of this file's output
  because the rule judged it safe (81.4%); it is flagged here so the change is
  not silent.
