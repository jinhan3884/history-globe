# WO-N3 — 05. Semantic & Claim Audit

## Claim-level verification protocol

Every authored narrative passed (or failed) `verifyDraft`:
- all inline citations `[P#]/[S#]/[K2]` must resolve to pack items;
- ≥1 content citation when passages/statements exist (no [K2]-only prose);
- every 3–4-digit year must appear in the pack (passages/statements/interval/
  prior-research notes) — ungrounded years are hard-rejected;
- meta-narrator vocabulary banned (the atlas / dataset / polygon / pipeline /
  this narrative / research product / measurement confidence / dataset boundary);
- length band 100–420 words.

## Results over the 200 PoC

```text
verified (citations resolve + years grounded + voice clean)   160
REQUIRES_MANUAL_REVIEW (kept unpublished as draft)             40
unsupported claimed facts in VERIFIED narratives              0
meta-narrator hits in VERIFIED narratives                      0
```

## Semantic hard rules re-checked

- temporal overlap ≠ causation — SPARQL candidates from N1 were demoted by
  the N1 QA passes and are only *context* in N3 packs; no cause is asserted
  from overlap.
- APPEARANCE ≠ FOUNDATION / OBSERVATION_END ≠ DISSOLUTION — boundary cases
  follow N2 (cause NOT_APPLICABLE_DATASET_BOUNDARY; historical state
  narrated; dataset limitation in Data Note).
- contraction ≠ defeat, expansion ≠ conquest — direction checks from the N1
  manual-QA round remain in force; the two surviving PROBABLE causes
  (Paraguay 1815, Polish–Lithuanian 1650) have direction-corrected mechanisms.
- No Cause/Driver fabrication — UNKNOWN_AFTER_RESEARCH is the default
  research outcome; drivers remain UNKNOWN without stored evidence.
- Partial explanation disclosure — multi-event intervals may cite several
  passages; a verified narrative must not present one event as explaining the
  whole polygon difference (draft instruction + audit).

## Known residual risk

The verifier guarantees citation/grounding/voice compliance, not full
historiographic accuracy — 40 drafts are withheld pending human review and
the 160 verified ones carry an explicit "awaits human verification" qualifier
for PROBABLE causes.
