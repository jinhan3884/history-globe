# WO-N4 — 05. Claim / Cause / Driver Audit

Date: 2026-09-07

## Claim-to-evidence mapping

Every authored union narrative cites its evidence inline ([P#] passages,
[S#] statements, [K2] spatial metrics). `verifyDraft` enforces:
- citation resolution (cited ids must exist in the context's pack);
- ≥1 content citation (prose cannot rest on [K2] alone when sources exist);
- year grounding (every 3–4-digit year in the prose must appear in the pack;
  measurement numerals followed by km/km²/% are excluded);
- meta-narrator vocabulary ban;
- 100–420 word band.

Result over 653 union narratives: **653 pass / 0 fail** (after the
measurement-numeral fix; drafts that failed were re-authored, not relaxed).

## Cause/Driver assertions

- Cause assertions in prose are limited to the researched cause layer
  (2 PROBABLE extract-verified transitions; everything else states
  unresolved-after-research or NOT_APPLICABLE for boundaries).
- Driver sentences render only with stored SUPPORTS_DRIVER evidence; drivers
  remain UNKNOWN otherwise.
- Same-period occurrence is never worded as causation; direction checks from
  the N1 QA (e.g. Passarowitz = Ottoman loss) remain in force.

## Conflicts and uncertainty

- Conflicting sources are disclosed (disputed causes state disagreement).
- Boundary narratives never fabricate foundation/dissolution; the dataset
  limitation lives in the Data Note.
- Zero fabricated causes/drivers in accepted output.
