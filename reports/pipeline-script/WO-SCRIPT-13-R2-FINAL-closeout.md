# WO-SCRIPT-13-R2 FINAL — Cache Recovery & Close-Out

**STATUS: PASS**

---
## 1. Collision List — All 25 Identified

| # | haEntityId | Name | Reason | Status |
|---|---|---|---|---|
| 1 | ha:polity:akwe | Akwê | SHARED_QID (Q978982) | ✅ Migrated |
| 2 | ha:polity:assiniboine | Assiniboine | SHARED_QID (Q2591288) | ✅ Migrated |
| 3 | ha:polity:athabaskan | Athabaskan | SHARED_QID (Q27475) | ✅ Migrated |
| 4 | ha:polity:austro_hungarian_empire | Austro-Hungarian Empire | SHARED_QID (Q28513) | ✅ Migrated |
| 5 | ha:polity:pagan | Pagan | SHARED_QID (Q29317) | ✅ Migrated |
| 6 | ha:polity:parhae | Parhae | SHARED_QID (Q28322) | ✅ Migrated |
| 7 | ha:polity:bari | Barí | NAME_SLUG | ❌ Deleted (invalid) |
| 8 | ha:polity:bosnia_herzegovina | Bosnia-Herzegovina | SHARED_QID (Q225) | ✅ Migrated |
| 9 | ha:polity:eastern_roman_empire | Eastern Roman Empire | SHARED_QID (Q12544) | ✅ Migrated |
| 10 | ha:polity:cochimi | Cochimí | SHARED_QID (Q3915551) | ✅ Migrated |
| 11 | ha:polity:korea | Korea | SHARED_QID (Q28179) | ✅ Migrated |
| 12 | ha:polity:muwekma | Muwekma | SHARED_QID (Q598406) | ✅ Migrated |
| 13 | ha:polity:imperial_japan | Imperial Japan | SHARED_QID (Q188712) | ✅ Migrated |
| 14 | ha:polity:guiana | Guiana | SHARED_QID (Q3769) | ✅ Migrated |
| 15 | ha:polity:sokoto_caliphate | Sokoto Caliphate | SHARED_QID (Q600524) | ✅ Migrated |
| 16 | ha:polity:han_empire | Han Empire | SHARED_QID (Q7209) | ✅ Migrated |
| 17 | ha:polity:inupiat | Inupiat | SHARED_QID (Q27183) | ✅ Migrated |
| 18 | ha:polity:kyivan_rus | Kyivan Rus | SHARED_QID (Q1108445) | ✅ Migrated |
| 19 | ha:polity:qing_empire | Qing Empire | SHARED_QID (Q8733) | ✅ Migrated |
| 20 | ha:polity:maratha_confederacy | Maratha Confederacy | SHARED_QID (Q83618) | ✅ Migrated |
| 21 | ha:polity:monte_alban | Monte Albán | NAME_SLUG | ❌ Deleted (invalid) |
| 22 | ha:polity:pallavas | Pallavas | SHARED_QID (Q15104320) | ✅ Migrated |
| 23 | ha:polity:sasanian_empire | Sasanian Empire | SHARED_QID (Q83891) | ✅ Migrated |
| 24 | ha:polity:polish_lithuanian_commonwealth | Polish–Lithuanian Commonwealth | SHARED_QID (Q172107) | ✅ Migrated |
| 25 | ha:polity:venice | Venice | SHARED_QID (Q641) | ✅ Migrated |

## 2. Migration Signature Check

All 23 QID-based migrations: **PASS** — same QID → same OHM result, valid for all sharing entities.
Both 2 NAME_SLUG migrations: **DELETED** — would have been wrong entity mapping; zero-result is the correct state.

## 3. OHM Structured Import (Ainu & Rajputana)

04 import now reads haEntityId from internal article metadata. Ainu's cache stores `entityId: null` (name-based query with no QID), so the import correctly records it without making up an entityId from the filename.

## 4. Final Declarations

03c FINAL STATUS: **CLOSED**
04 SCRIPT STATUS: **READY**
05 FINAL STATUS: **CLOSED**
READY_FOR_SOURCE_NORMALIZATION_06A_06B_06C: **YES**