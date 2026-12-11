#!/usr/bin/env python3
"""
Project Alexandria — Step 08 Build Historical Timeline

Build entity-level historical timelines from Step 07 temporal normalization.

Process:
    1. Load Step 06 facts (entityId, property, value, source)
    2. Load Step 07 temporal normalization (start, end, precision, type)
    3. Join by factId
    4. Map all entity IDs to HA entity IDs
    5. Group by entity, sort temporally
    6. Classify temporal fact types
    7. Detect overlaps and conflicts
    8. Output timelines per entity

No new dates are inferred. Unresolved facts are NOT placed on timelines.
Local Qwen is NOT used.

Output extends the existing EntityHistoricalTimeline interface with
additional metadata fields.
"""

from __future__ import annotations

import json
import os
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent

DEFAULT_TEMPORAL_NORM = PROJECT_ROOT / "data/normalized/temporal-normalization.json"
DEFAULT_UNRESOLVED = PROJECT_ROOT / "data/normalized/temporal-unresolved.json"
DEFAULT_SOURCE_FACTS = [
    PROJECT_ROOT / "data/normalized/wikipedia-facts.json",
    PROJECT_ROOT / "data/normalized/ohm-facts.json",
    PROJECT_ROOT / "data/normalized/wikidata-facts.json",
]
DEFAULT_ENTITY_REGISTRY = PROJECT_ROOT / "data/entities.json"
DEFAULT_OUTPUT = PROJECT_ROOT / "data/normalized/historical-timeline.json"
DEFAULT_CONFLICT_OUTPUT = PROJECT_ROOT / "data/normalized/timeline-conflicts.json"
DEFAULT_OVERLAP_OUTPUT = PROJECT_ROOT / "data/normalized/timeline-overlaps.json"

# ---------------------------------------------------------------------------
# Temporal type classification
# ---------------------------------------------------------------------------

def classify_temporal_type(
    start: str | None,
    end: str | None,
    event_date: int | None,
    precision: str | None,
    certainty: str | None,
) -> str:
    """Classify a temporal fact into POINT, RANGE, OPEN_START, OPEN_END,
    or APPROXIMATE based on available temporal information.

    Uses Step 07 fields. Does NOT infer new dates.
    """
    if precision == "century" or precision == "decade":
        return "APPROXIMATE"
    if certainty in ("approximate", "ambiguous"):
        return "APPROXIMATE"

    if event_date is not None:
        return "POINT"

    if start is not None and end is not None:
        if start == end:
            return "POINT"
        return "RANGE"

    if start is not None and end is None:
        return "OPEN_END"

    if start is None and end is not None:
        return "OPEN_START"

    return "UNKNOWN"


# ---------------------------------------------------------------------------
# Load helpers
# ---------------------------------------------------------------------------

def load_json(path: Path) -> list[dict[str, Any]] | dict[str, Any]:
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def build_entity_name_map(registry: dict[str, Any]) -> tuple[dict[str, str], dict[str, dict[str, str]]]:
    """Build HA entity name lookup and QID→HA mapping from registry."""
    ha_names: dict[str, str] = {}
    qid_map: dict[str, dict[str, str]] = {}

    for e in registry.get("entities", []):
        eid = e.get("entityId")
        name = e.get("name") or eid
        if eid:
            ha_names[eid] = name
        qid = e.get("wikidataId")
        if qid and eid:
            qid_map[qid] = {"entityId": eid, "name": name}
        # aliases may contain other IDs
        for alias in e.get("aliases") or []:
            if alias and eid:
                qid_map[alias] = {"entityId": eid, "name": name}

    return ha_names, qid_map


def resolve_ha_entity_id(
    raw_id: str,
    qid_map: dict[str, dict[str, str]],
) -> str:
    """Map a raw entity ID (Q-prefixed, ohm:, ha:) to HA entity ID."""
    # Already HA-prefixed
    if raw_id.startswith("ha:"):
        return raw_id
    # Wikidata QID
    if raw_id.startswith("Q") and raw_id in qid_map:
        return qid_map[raw_id]["entityId"]
    # OHM catch-all
    return raw_id  # keep as-is


def get_entity_name(
    ha_entity_id: str,
    qid_map: dict[str, dict[str, str]],
    ha_names: dict[str, str],
    raw_id: str | None = None,
) -> str:
    """Get display name for an entity."""
    if ha_entity_id in ha_names:
        return ha_names[ha_entity_id]
    # Try looking up via raw QID
    if raw_id and raw_id in qid_map:
        return qid_map[raw_id]["name"]
    return ha_entity_id  # fallback: use ID as name


# ---------------------------------------------------------------------------
# Fact → Timeline Item conversion
# ---------------------------------------------------------------------------

def build_timeline_item(
    fact: dict[str, Any],
    tn: dict[str, Any] | None,
) -> dict[str, Any] | None:
    """Convert a Step 06 fact + Step 07 normalization into a timeline item.

    Returns None if the fact has no temporal data (unresolved).
    """
    if tn is None or tn.get("normalization_method") == "unresolved":
        return None

    # Temporal type classification
    ttype = classify_temporal_type(
        tn.get("start"),
        tn.get("end"),
        tn.get("eventDate"),
        tn.get("precision"),
        tn.get("certainty"),
    )

    return {
        "factId": fact["factId"],
        "factType": fact.get("factType"),
        "property": fact.get("property"),
        "propertyId": fact.get("propertyId"),
        "value": fact.get("value"),
        # Temporal fields
        "start": tn.get("start"),
        "end": tn.get("end"),
        "validFrom": tn.get("validFrom"),
        "validTo": tn.get("validTo"),
        "eventDate": tn.get("eventDate"),
        "temporalType": ttype,
        "temporalKind": tn.get("temporalKind"),
        "temporalPrecision": tn.get("temporalPrecision"),
        "temporalCertainty": tn.get("temporalCertainty"),
        "precision": tn.get("precision"),
        "certainty": tn.get("certainty"),
        "temporalSource": tn.get("temporalSource"),
        "normalizationMethod": tn.get("normalization_method"),
        # Provenance
        "sourcePassageIds": fact.get("sourcePassageIds", []),
        "evidenceLocator": fact.get("evidenceLocator"),
        "articleTitle": fact.get("articleTitle"),
        "sectionTitle": fact.get("sectionTitle"),
        "qualifiers": fact.get("qualifiers", []),
        "references": fact.get("references", []),
        "linkedEntityIds": fact.get("linkedEntityIds", []),
        "rawTemporalText": tn.get("rawTemporalText"),
    }


# ---------------------------------------------------------------------------
# Temporal sort key
# ---------------------------------------------------------------------------

def _temporal_sort_key(item: dict[str, Any]) -> tuple:
    """Sort key for timeline items: start year asc, end year asc, factId stable.

    Uses validFrom/validTo (numeric years) to correctly handle BCE (<0) dates.
    ISO string comparison (`-0375-01-01` > `+0014-01-01` in ASCII) would
    sort BCE dates after CE dates, which is wrong.
    """
    vf = item.get("validFrom")
    vt = item.get("validTo")
    ev = item.get("eventDate")

    if ev is not None:
        return (0, ev, ev, item["factId"])
    if vf is not None:
        return (0, vf, vt or vf, item["factId"])
    # No temporal data — sort last
    return (1, 9999999, 9999999, item["factId"])


# ---------------------------------------------------------------------------
# Overlap and conflict detection
# ---------------------------------------------------------------------------

def check_overlap(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Check if two timeline items overlap temporally."""
    a_start = a.get("start") or a.get("eventDate")
    a_end = a.get("end") or a.get("start") or a.get("eventDate")
    b_start = b.get("start") or b.get("eventDate")
    b_end = b.get("end") or b.get("start") or b.get("eventDate")

    if not a_start or not b_start:
        return False

    # Convert ISO strings to comparable form
    return a_start <= b_end and b_start <= a_end


def check_conflict(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Check if two items are potential temporal conflicts:
    Same property, overlapping time, different values.
    """
    if a.get("property") != b.get("property"):
        return False
    if a.get("value") == b.get("value"):
        return False
    if not check_overlap(a, b):
        return False
    # Same property, overlapping, different value → conflict candidate
    return True


# ---------------------------------------------------------------------------
# Main timeline builder
# ---------------------------------------------------------------------------

def build_entity_timeline(
    entity_id: str,
    entity_name: str,
    items: list[dict[str, Any]],
    unresolved_count: int,
) -> dict[str, Any]:
    """Build a single entity timeline with stats."""
    items.sort(key=_temporal_sort_key)

    # Source provenance summary
    source_provenance: dict[str, list[str]] = {}
    for item in items:
        src = item.get("temporalSource") or "unknown"
        if src not in source_provenance:
            source_provenance[src] = []
        source_provenance[src].append(item["factId"])

    # Count temporal types
    type_counts: Counter = Counter()
    for item in items:
        type_counts[item.get("temporalType", "UNKNOWN")] += 1

    # Detect overlaps among temporally adjacent items
    overlaps = []
    for i in range(len(items) - 1):
        if check_overlap(items[i], items[i + 1]):
            overlaps.append((items[i]["factId"], items[i + 1]["factId"]))

    # Detect conflicts
    conflicts = []
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if check_conflict(items[i], items[j]):
                conflicts.append({
                    "factA": items[i]["factId"],
                    "factB": items[j]["factId"],
                    "property": items[i]["property"],
                    "valueA": items[i]["value"],
                    "valueB": items[j]["value"],
                })

    timeline = {
        "entityId": entity_id,
        "entityName": entity_name,
        "items": items,
        "sourceProvenance": source_provenance,
        "stats": {
            "normalizedFactCount": len(items),
            "unresolvedFactCount": unresolved_count,
            "totalFactCount": len(items) + unresolved_count,
        },
        "temporalTypeCounts": dict(type_counts),
        "overlapCount": len(overlaps),
        "conflictCount": len(conflicts),
    }

    return timeline


# ---------------------------------------------------------------------------
# Duplicate detection
# ---------------------------------------------------------------------------

def find_duplicates(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Find duplicate candidates: same factId appearing multiple times."""
    seen: dict[str, list[int]] = {}
    duplicates = []
    for idx, item in enumerate(items):
        fid = item["factId"]
        if fid in seen:
            duplicates.append({
                "factId": fid,
                "indices": seen[fid] + [idx],
                "value": item.get("value"),
            })
        else:
            seen[fid] = [idx]
    return duplicates


# ---------------------------------------------------------------------------
# Full processing
# ---------------------------------------------------------------------------

def build_all_timelines(
    facts: list[dict[str, Any]],
    temporal_normalizations: list[dict[str, Any]],
    unresolved: list[dict[str, Any]],
    ha_names: dict[str, str],
    qid_map: dict[str, dict[str, str]],
    sample_size: int | None = None,
) -> tuple[
    dict[str, dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
    dict[str, Any],
]:
    """Process all facts into entity timelines.

    Returns:
        timelines: dict of entityId → timeline
        all_overlaps: list of overlap pairs
        all_conflicts: list of conflict candidates
        stats: processing statistics
    """
    # Index Step 07 by factId
    tn_by_id: dict[str, dict[str, Any]] = {}
    for tn in temporal_normalizations:
        tn_by_id[tn["factId"]] = tn

    # Index unresolved by factId
    unresolved_ids: set[str] = set()
    for u in unresolved:
        unresolved_ids.add(u["factId"])

    # Build entity→items mapping + track unresolved counts
    entity_items: dict[str, list[dict[str, Any]]] = {}
    entity_unresolved_counts: Counter = Counter()

    if sample_size:
        facts = facts[:sample_size]

    for fact in facts:
        fact_id = fact["factId"]
        tn = tn_by_id.get(fact_id)

        timeline_item = build_timeline_item(fact, tn)
        if timeline_item is None:
            # Unresolved fact — count per entity
            raw_eid = fact.get("subjectEntityId") or "unknown"
            ha_eid = resolve_ha_entity_id(raw_eid, qid_map)
            entity_unresolved_counts[ha_eid] += 1
            continue

        # Resolve entity ID
        raw_eid = fact.get("subjectEntityId") or "unknown"
        ha_eid = resolve_ha_entity_id(raw_eid, qid_map)
        if ha_eid not in entity_items:
            entity_items[ha_eid] = []
        entity_items[ha_eid].append(timeline_item)

    # Build timelines
    timelines: dict[str, dict[str, Any]] = {}
    all_overlaps: list[dict[str, Any]] = []
    all_conflicts: list[dict[str, Any]] = []
    total_duplicates = 0

    for entity_id, items in entity_items.items():
        name = get_entity_name(entity_id, qid_map, ha_names)
        unres_count = entity_unresolved_counts.get(entity_id, 0)
        timeline = build_entity_timeline(entity_id, name, items, unres_count)

        # Check duplicates
        dups = find_duplicates(items)
        if dups:
            total_duplicates += len(dups)

        # Collect overlaps and conflicts
        for a_idx in range(len(items)):
            for b_idx in range(a_idx + 1, len(items)):
                if check_overlap(items[a_idx], items[b_idx]):
                    all_overlaps.append({
                        "entityId": entity_id,
                        "factA": items[a_idx]["factId"],
                        "factB": items[b_idx]["factId"],
                        "startA": items[a_idx].get("start"),
                        "endA": items[a_idx].get("end"),
                        "startB": items[b_idx].get("start"),
                        "endB": items[b_idx].get("end"),
                    })
                if check_conflict(items[a_idx], items[b_idx]):
                    all_conflicts.append({
                        "entityId": entity_id,
                        "property": items[a_idx]["property"],
                        "factA": items[a_idx]["factId"],
                        "factB": items[b_idx]["factId"],
                        "valueA": items[a_idx]["value"],
                        "valueB": items[b_idx]["value"],
                    })

        timelines[entity_id] = timeline

    # Aggregate statistics
    type_counts_total: Counter = Counter()
    for t in timelines.values():
        for item in t.get("items", []):
            type_counts_total[item.get("temporalType", "UNKNOWN")] += 1

    entity_with_facts = len(entity_items)
    entity_only_unresolved = sum(
        1 for eid in entity_unresolved_counts
        if eid not in entity_items
    )

    stats = {
        "totalStep07Records": len(temporal_normalizations),
        "totalStep06Facts": len(facts),
        "normalizedTemporalRecords": len(tn_by_id) - sum(1 for tn in temporal_normalizations if tn.get("normalization_method") == "unresolved"),
        "unresolvedTemporalRecords": sum(1 for tn in temporal_normalizations if tn.get("normalization_method") == "unresolved"),
        "entitiesWithTimelines": entity_with_facts,
        "entitiesWithOnlyUnresolved": entity_only_unresolved,
        "totalTimelineItems": sum(len(t["items"]) for t in timelines.values()),
        "temporalTypeCounts": dict(type_counts_total),
        "totalOverlaps": len(all_overlaps),
        "totalConflicts": len(all_conflicts),
        "totalDuplicateCandidates": total_duplicates,
        "validationFailures": 0,
    }

    return timelines, all_overlaps, all_conflicts, stats


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate_timelines(timelines: dict[str, dict[str, Any]]) -> list[str]:
    """Validate timeline data. Returns list of issues."""
    issues = []

    for entity_id, timeline in timelines.items():
        # entityId match
        if timeline.get("entityId") != entity_id:
            issues.append(f"entityId mismatch: {entity_id} vs {timeline.get('entityId')}")

        items = timeline.get("items", [])
        for idx, item in enumerate(items):
            # start <= end if both present
            start = item.get("start")
            end = item.get("end")
            vf = item.get("validFrom")
            vt = item.get("validTo")
            
            # start <= end via numeric validFrom/validTo (handles BCE correctly)
            if vf is not None and vt is not None and vf > vt:
                issues.append(f"{entity_id} item[{idx}] {item['factId']}: validFrom({vf}) > validTo({vt})")

            # Sort order check (use validFrom numeric, string comparison fails for BCE)
            if idx > 0:
                prev = items[idx - 1]
                def _sort_key(it):
                    ev = it.get("eventDate")
                    vf = it.get("validFrom")
                    if ev is not None:
                        return 0, ev, ev
                    if vf is not None:
                        return 0, vf, it.get("validTo") or vf
                    return 1, 0, 0
                prev_key = _sort_key(prev)
                curr_key = _sort_key(item)
                if curr_key < prev_key:
                    issues.append(f"{entity_id} item[{idx}] {item['factId']}: out of order (numeric: prev={prev_key[1]}, curr={curr_key[1]})")

        # Stats consistency
        stats = timeline.get("stats", {})
        if stats.get("normalizedFactCount") != len(items):
            issues.append(f"{entity_id}: stats.normalizedFactCount ({stats.get('normalizedFactCount')}) != items count ({len(items)})")

    return issues


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------

def write_output(
    timelines: dict[str, dict[str, Any]],
    conflicts: list[dict[str, Any]],
    overlaps: list[dict[str, Any]],
    output_path: Path,
    conflict_path: Path,
    overlap_path: Path,
) -> None:
    """Write timeline and aux outputs."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    conflict_path.parent.mkdir(parents=True, exist_ok=True)
    overlap_path.parent.mkdir(parents=True, exist_ok=True)

    # Write timelines as list
    timeline_list = list(timelines.values())
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(timeline_list, f, ensure_ascii=False, indent=2)
    print(f"  Written: {output_path} ({len(timeline_list)} entity timelines)")

    with open(conflict_path, 'w', encoding='utf-8') as f:
        json.dump(conflicts, f, ensure_ascii=False, indent=2)
    print(f"  Written: {conflict_path} ({len(conflicts)} conflicts)")

    with open(overlap_path, 'w', encoding='utf-8') as f:
        json.dump(overlaps, f, ensure_ascii=False, indent=2)
    print(f"  Written: {overlap_path} ({len(overlaps)} overlaps)")


def print_summary(stats: dict[str, Any], elapsed: float) -> str:
    """Print and return execution summary."""
    lines = [
        "=" * 60,
        "STEP 08 — HISTORICAL TIMELINE EXECUTION SUMMARY",
        "=" * 60,
        "",
        f"Total Step 07 records:         {stats['totalStep07Records']:>8,}",
        f"  Normalized temporal:         {stats['normalizedTemporalRecords']:>8,}",
        f"  Unresolved temporal:         {stats['unresolvedTemporalRecords']:>8,}",
        "",
        f"Step 06 facts loaded:          {stats['totalStep06Facts']:>8,}",
        "",
        f"Entities with timelines:       {stats['entitiesWithTimelines']:>8,}",
        f"Entities only unresolved:      {stats['entitiesWithOnlyUnresolved']:>8,}",
        f"Total timeline items:          {stats['totalTimelineItems']:>8,}",
        "",
        "Temporal type breakdown:",
    ]
    for ttype, count in sorted(stats.get("temporalTypeCounts", {}).items()):
        lines.append(f"  {ttype:20s} {count:>8,}")

    lines.extend([
        "",
        f"Overlap pairs:                 {stats['totalOverlaps']:>8,}",
        f"Conflict candidates:           {stats['totalConflicts']:>8,}",
        f"Duplicate candidates:          {stats['totalDuplicateCandidates']:>8,}",
        f"Validation failures:           {stats['validationFailures']:>8,}",
        "",
        f"Processing time:               {elapsed:.1f}s",
        "=" * 60,
    ])

    summary = "\n".join(lines)
    print(summary)
    return summary


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    import argparse

    parser = argparse.ArgumentParser(
        description="Step 08 — Build Historical Timeline",
    )
    parser.add_argument(
        "--tn", default=str(DEFAULT_TEMPORAL_NORM),
        help="Step 07 temporal normalization file",
    )
    parser.add_argument(
        "--unresolved", default=str(DEFAULT_UNRESOLVED),
        help="Step 07 unresolved temporal data",
    )
    parser.add_argument(
        "--sources", nargs="*", default=[str(p) for p in DEFAULT_SOURCE_FACTS],
        help="Step 06 normalized fact files (default: wikipedia, ohm, wikidata)",
    )
    parser.add_argument(
        "--entity-registry", default=str(DEFAULT_ENTITY_REGISTRY),
        help="Entity registry file",
    )
    parser.add_argument(
        "--output", default=str(DEFAULT_OUTPUT),
        help="Output path for timelines",
    )
    parser.add_argument(
        "--conflict-output", default=str(DEFAULT_CONFLICT_OUTPUT),
        help="Output path for conflict candidates",
    )
    parser.add_argument(
        "--overlap-output", default=str(DEFAULT_OVERLAP_OUTPUT),
        help="Output path for overlap pairs",
    )
    parser.add_argument(
        "--sample", type=int, default=None,
        help="Process only first N Step 06 facts (sample mode)",
    )

    args = parser.parse_args()
    start_time = time.time()

    print(f"Step 08 Historical Timeline — started {datetime.now(timezone.utc).isoformat()}")
    print()

    # 1. Load inputs
    print("Loading Step 07 temporal normalization...")
    tn = load_json(Path(args.tn))
    unresolved = load_json(Path(args.unresolved))
    print(f"  Temporal normalization: {len(tn):,} records")
    print(f"  Unresolved: {len(unresolved):,} records")

    print("\nLoading Step 06 facts...")
    all_facts: list[dict[str, Any]] = []
    for fp in [Path(s) for s in args.sources]:
        batch = load_json(fp)
        all_facts.extend(batch)
        print(f"  {fp.name}: {len(batch):,} facts")
    print(f"  Total: {len(all_facts):,} facts")

    print("\nLoading entity registry...")
    entity_registry = load_json(Path(args.entity_registry))
    ha_names, qid_map = build_entity_name_map(entity_registry)
    print(f"  HA entity names: {len(ha_names):,}")
    print(f"  QID→HA mappings: {len(qid_map):,}")
    print()

    # 2. Build timelines
    print("Building entity timelines...")
    timelines, conflicts, overlaps, stats = build_all_timelines(
        all_facts, tn, unresolved, ha_names, qid_map,
        sample_size=args.sample,
    )
    print(f"  {len(timelines)} entity timelines built")
    print(f"  {stats['totalTimelineItems']:,} total timeline items")
    print(f"  {stats['totalOverlaps']} overlap pairs detected")
    print(f"  {stats['totalConflicts']} conflict candidates detected")
    print()

    # 3. Validate
    print("Validating timelines...")
    issues = validate_timelines(timelines)
    if issues:
        print(f"  WARNING: {len(issues)} validation issues:")
        for issue in issues[:20]:
            print(f"    {issue}")
        stats["validationFailures"] = len(issues)
    else:
        print("  All timelines pass validation ✓")
    print()

    # 4. Write output
    print("Writing output files...")
    write_output(
        timelines, conflicts, overlaps,
        Path(args.output), Path(args.conflict_output), Path(args.overlap_output),
    )
    print()

    # 5. Summary
    elapsed = time.time() - start_time
    summary = print_summary(stats, elapsed)

    return summary


if __name__ == "__main__":
    main()