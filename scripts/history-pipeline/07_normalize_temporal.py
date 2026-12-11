#!/usr/bin/env python3
"""
Project Alexandria — Step 07 Temporal Normalization

Normalize temporal fields from Step 06 normalized facts into a common
temporal representation. Uses deterministic parsing first; unresolved
cases are queued for optional Local Qwen fallback.

Output extends the existing TemporalNormalization schema with additional
fields: start/end (ISO dates), precision (detailed), certainty, calendar,
normalization_method.

Usage:
    python scripts/history-pipeline/07_normalize_temporal.py
        [--sources data/normalized/wikipedia-facts.json ...]
        [--output data/normalized/temporal-normalization.json]
        [--ohm-source-dir data/sources/ohm]
        [--wd-source-dir data/sources/wikidata]
        [--qwen-url http://127.0.0.1:8080]
        [--sample N]
        [--help]

Operation:
    1. Deterministic pass — parse structured temporal fields by pattern
    2. Unresolved extraction — collect everything deterministic failed on
    3. [Optional] Local Qwen fallback — unresolved natural language
    4. Validation — start <= end, no invalid dates, BCE handling
    5. Output — normalized dataset + unresolved dataset + summary
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from collections import Counter
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent  # scripts/../.. → project root

DEFAULT_SOURCES = [
    PROJECT_ROOT / "data/normalized/wikipedia-facts.json",
    PROJECT_ROOT / "data/normalized/ohm-facts.json",
    PROJECT_ROOT / "data/normalized/wikidata-facts.json",
]
DEFAULT_OUTPUT = PROJECT_ROOT / "data/normalized/temporal-normalization.json"
DEFAULT_UNRESOLVED_OUTPUT = PROJECT_ROOT / "data/normalized/temporal-unresolved.json"
DEFAULT_LLM_OUTPUT = PROJECT_ROOT / "data/normalized/temporal-llm-assisted.json"

DEFAULT_OHM_SOURCE_DIR = PROJECT_ROOT / "data/sources/ohm"
DEFAULT_WD_SOURCE_DIR = PROJECT_ROOT / "data/sources/wikidata"

# Wikidata temporal qualifier PIDs
TEMPORAL_QUALIFIER_PIDS = {"P580", "P582", "P585"}

# Precision-to-label mapping for Wikidata
WD_PRECISION_LABELS: dict[int, str] = {
    11: "day",
    10: "month",
    9: "year",
    8: "decade",
    7: "century",
    6: "millennium",
}

# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------

@dataclass
class TemporalNormalization:
    """Normalized temporal information for a single fact.

    Extends the existing TypeScript TemporalNormalization with additional
    fields for detailed precision, calendar, and normalization method.
    """
    # Core fields (matching existing TS schema)
    factId: str
    temporalKind: str  # POINT_EVENT | DURATION_EVENT | STATE | PROCESS | UNDATED_CONTEXT
    validFrom: int | None
    validTo: int | None
    eventDate: int | None
    temporalPrecision: str  # EXACT | APPROXIMATE | INFERRED_FROM_SECTION | INFERRED_FROM_CONTEXT | UNKNOWN
    temporalCertainty: str  # CERTAIN | PROBABLE | AMBIGUOUS | CONFLICTING | UNKNOWN
    temporalSource: str | None
    rawTemporalText: str | None

    # Extended fields (Step 07 additions)
    start: str | None  # ISO date string, e.g. "1066-01-01"
    end: str | None    # ISO date string, e.g. "1066-12-31"
    rawText: str | None  # original raw expression (same as rawTemporalText)
    precision: str | None  # detailed: year, month, day, century, decade, range, approximate_period
    certainty: str | None  # detailed: exact, approximate, ambiguous, inferred
    calendar: str | None  # gregorian, julian, null
    normalization_method: str  # deterministic | llm | unresolved

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class TemporalStats:
    total_input_facts: int = 0
    facts_with_temporal_info: int = 0
    deterministic_normalized: int = 0
    sent_to_llm: int = 0
    llm_success: int = 0
    llm_validation_failures: int = 0
    final_unresolved: int = 0
    failed: int = 0
    duplicate_llm_calls_avoided_by_cache: int = 0
    llm_total_processing_time: float = 0.0
    llm_average_response_time: float = 0.0
    source_counts: dict[str, int] = field(default_factory=dict)
    deterministic_counts: Counter = field(default_factory=Counter)


# ---------------------------------------------------------------------------
# Deterministic temporal parser
# ---------------------------------------------------------------------------

# Pattern: "3–8", "0–1669", "22–1750", "1000-1500"
RANGE_PATTERN = re.compile(
    r'^(\d{1,4})\s*[–\-–]\s*(\d{1,4})$'
)

# Pattern: "44–44" (single year encoded as range)
SINGLE_YEAR_RANGE = re.compile(
    r'^(\d{1,4})\s*[–\-–]\s*\1$'
)

# Pattern: pure year "1066", "-500"
YEAR_PATTERN = re.compile(
    r'^-?\d{1,5}$'
)

# Century detection
CENTURY_WORDS = re.compile(
    r'(\d{1,2})(?:st|nd|rd|th)\s*(?:century|cent\.|c\.)', re.IGNORECASE
)

# Millennium
MILLENNIUM_WORDS = re.compile(
    r'(\d{1,2})(?:st|nd|rd|th)\s*(?:millennium|millen\.)', re.IGNORECASE
)

# Decade: "1850s", "the 1850s"
DECADE_PATTERN = re.compile(
    r'\b(\d{3})0s\b'
)

# Circa / c. / ca. / ~
CIRCA_PREFIX = re.compile(
    r'^(?:circa|c\.|ca\.|~|approx\.?)\s*', re.IGNORECASE
)

# Before / after
BEFORE_PATTERN = re.compile(
    r'^before\s+(\d{1,4})$', re.IGNORECASE
)
AFTER_PATTERN = re.compile(
    r'^after\s+(\d{1,4})$', re.IGNORECASE
)

# BCE/BC/CE/AD
ERA_SUFFIX = re.compile(
    r'(\d{1,4})\s*(BCE?|CE|AD|BC)\b', re.IGNORECASE
)
ERA_PREFIX = re.compile(
    r'(BCE?|CE|AD|BC)\s*(\d{1,4})\b', re.IGNORECASE
)

# Wikidata ISO-like time: "-0550-00-00T00:00:00Z" or "+1850-00-00T00:00:00Z"
WD_TIME_PATTERN = re.compile(
    r'^([+-]?\d{1,6})(?:-(\d{2}))?(?:-(\d{2}))?T'
)


def _is_valid_year(year: int) -> bool:
    """Check if a year is within reasonable historical bounds."""
    # Accept from 10000 BCE to 2100 CE
    return -10000 <= year <= 2100


def _year_to_iso(year: int, month: int = 1, day: int = 1) -> str:
    """Convert (possibly negative) year to ISO-like date string."""
    if year < 0:
        # Astronomical year: -1000 → "1001 BCE" in ISO-extended
        # We'll store as "-001000-01-01" for sorting
        sign = "-"
        abs_year = -year
    else:
        sign = "+"
        abs_year = year
    return f"{sign}{abs_year:04d}-{month:02d}-{day:02d}"


def _iso_to_year(iso_str: str) -> int | None:
    """Extract astronomical year from ISO date string."""
    if not iso_str:
        return None
    match = re.match(r'^([+-])(\d{4,6})-', iso_str)
    if not match:
        return None
    sign = match.group(1)
    year = int(match.group(2))
    if sign == '-':
        return -year
    return year


def parse_temporal_hint_range(hint: str) -> dict[str, Any] | None:
    """Parse a temporal hint in range format like '3–8', '0–1669'.

    Returns dict with normalized fields or None if not a simple range.
    """
    hint = hint.strip()

    # Check for single-year range "44–44"
    m = SINGLE_YEAR_RANGE.match(hint)
    if m:
        year = int(m.group(1))
        if _is_valid_year(year):
            return {
                "validFrom": year,
                "validTo": year,
                "eventDate": year,
                "temporalPrecision": "EXACT",
                "temporalCertainty": "CERTAIN",
                "start": _year_to_iso(year),
                "end": _year_to_iso(year),
                "precision": "year",
                "certainty": "exact",
                "rawText": hint,
            }

    # Check for year range "3–8", "0–1669"
    m = RANGE_PATTERN.match(hint)
    if m:
        from_year = int(m.group(1))
        to_year = int(m.group(2))
        if _is_valid_year(from_year) and _is_valid_year(to_year) and from_year <= to_year:
            return {
                "validFrom": from_year,
                "validTo": to_year,
                "eventDate": None,
                "temporalPrecision": "INFERRED_FROM_CONTEXT",
                "temporalCertainty": "PROBABLE",
                "start": _year_to_iso(from_year),
                "end": _year_to_iso(to_year),
                "precision": "range",
                "certainty": "inferred",
                "rawText": hint,
            }

    # Check for bare year
    if YEAR_PATTERN.match(hint):
        year = int(hint)
        if _is_valid_year(year):
            return {
                "validFrom": year,
                "validTo": year,
                "eventDate": year,
                "temporalPrecision": "EXACT",
                "temporalCertainty": "CERTAIN",
                "start": _year_to_iso(year),
                "end": _year_to_iso(year),
                "precision": "year",
                "certainty": "exact",
                "rawText": hint,
            }

    return None


def parse_deterministic_text(text: str) -> dict[str, Any] | None:
    """Try to extract temporal information from a natural language string.

    Handles: century, millennium, decade, circa, before, after, BCE/BC, CE/AD.
    Returns normalized dict or None if no pattern matches.
    """
    original = text.strip()
    if not original:
        return None

    # Check for century pattern
    m = CENTURY_WORDS.search(original)
    if m:
        century = int(m.group(1))
        start_year = (century - 1) * 100
        end_year = century * 100 - 1
        # Check for "late", "early", "mid" qualifiers
        prefix = original[:m.start()].lower().strip()
        if "late" in prefix:
            start_year = start_year + 50
            precision_lbl = "approximate_period"
            certainty = "approximate"
        elif "early" in prefix:
            end_year = start_year + 49
            precision_lbl = "approximate_period"
            certainty = "approximate"
        elif "mid" in prefix:
            start_year = start_year + 25
            end_year = start_year + 49
            precision_lbl = "approximate_period"
            certainty = "approximate"
        else:
            precision_lbl = "century"
            certainty = "approximate"

        return {
            "validFrom": start_year,
            "validTo": end_year,
            "eventDate": None,
            "temporalPrecision": "APPROXIMATE",
            "temporalCertainty": "PROBABLE",
            "start": _year_to_iso(start_year),
            "end": _year_to_iso(end_year),
            "precision": precision_lbl,
            "certainty": certainty,
            "rawText": original,
        }

    # Check for millennium
    m = MILLENNIUM_WORDS.search(original)
    if m:
        mill = int(m.group(1))
        start_year = (mill - 1) * 1000
        end_year = mill * 1000 - 1
        return {
            "validFrom": start_year,
            "validTo": end_year,
            "eventDate": None,
            "temporalPrecision": "APPROXIMATE",
            "temporalCertainty": "PROBABLE",
            "start": _year_to_iso(start_year),
            "end": _year_to_iso(end_year),
            "precision": "millennium",
            "certainty": "approximate",
            "rawText": original,
        }

    # Check for decade "1850s"
    m = DECADE_PATTERN.search(original)
    if m:
        decade_start = int(m.group(1)) * 10
        decade_end = decade_start + 9
        return {
            "validFrom": decade_start,
            "validTo": decade_end,
            "eventDate": None,
            "temporalPrecision": "APPROXIMATE",
            "temporalCertainty": "PROBABLE",
            "start": _year_to_iso(decade_start),
            "end": _year_to_iso(decade_end),
            "precision": "decade",
            "certainty": "approximate",
            "rawText": original,
        }

    # Check for era suffix "1066 BC", "500 BCE", "44 AD", "1066 CE"
    m = ERA_SUFFIX.search(original)
    if m:
        year = int(m.group(1))
        era = m.group(2).upper()
        if era in ("BC", "BCE"):
            year = -year
        if _is_valid_year(year):
            return {
                "validFrom": year,
                "validTo": year,
                "eventDate": year,
                "temporalPrecision": "EXACT",
                "temporalCertainty": "CERTAIN",
                "start": _year_to_iso(year),
                "end": _year_to_iso(year),
                "precision": "year",
                "certainty": "exact",
                "rawText": original,
            }

    # Check for era prefix "BC 1066"
    m = ERA_PREFIX.search(original)
    if m:
        era = m.group(1).upper()
        year = int(m.group(2))
        if era in ("BC", "BCE"):
            year = -year
        if _is_valid_year(year):
            return {
                "validFrom": year,
                "validTo": year,
                "eventDate": year,
                "temporalPrecision": "EXACT",
                "temporalCertainty": "CERTAIN",
                "start": _year_to_iso(year),
                "end": _year_to_iso(year),
                "precision": "year",
                "certainty": "exact",
                "rawText": original,
            }

    # Check for circa
    m = CIRCA_PREFIX.match(original)
    if m:
        remainder = original[m.end():].strip()
        parsed = parse_deterministic_text(remainder)
        if parsed:
            parsed["temporalPrecision"] = "APPROXIMATE"
            parsed["temporalCertainty"] = "AMBIGUOUS"
            parsed["certainty"] = "approximate"
            parsed["rawText"] = original
            return parsed

    # Before / after
    m = BEFORE_PATTERN.match(original)
    if m:
        year = int(m.group(1))
        if _is_valid_year(year):
            return {
                "validFrom": None,
                "validTo": year,
                "eventDate": None,
                "temporalPrecision": "INFERRED_FROM_CONTEXT",
                "temporalCertainty": "AMBIGUOUS",
                "start": None,
                "end": _year_to_iso(year),
                "precision": "before",
                "certainty": "ambiguous",
                "rawText": original,
            }

    m = AFTER_PATTERN.match(original)
    if m:
        year = int(m.group(1))
        if _is_valid_year(year):
            return {
                "validFrom": year,
                "validTo": None,
                "eventDate": None,
                "temporalPrecision": "INFERRED_FROM_CONTEXT",
                "temporalCertainty": "AMBIGUOUS",
                "start": _year_to_iso(year),
                "end": None,
                "precision": "after",
                "certainty": "ambiguous",
                "rawText": original,
            }

    return None


def parse_wikidata_time_value(time_str: str, precision: int = 9) -> dict[str, Any] | None:
    """Parse a Wikidata time value (+1850-00-00T00:00:00Z) into ours."""
    if not time_str:
        return None

    m = WD_TIME_PATTERN.match(time_str)
    if not m:
        return None

    year_str = m.group(1)
    month_str = m.group(2) or "00"
    day_str = m.group(3) or "00"

    # Convert astronomical year
    if year_str.startswith('-'):
        year = -int(year_str[1:])
    elif year_str.startswith('+'):
        year = int(year_str[1:])
    else:
        year = int(year_str)

    prec_label = WD_PRECISION_LABELS.get(precision, "unknown")
    if _is_valid_year(year):
        result = {
            "validFrom": year,
            "validTo": year,
            "eventDate": year,
            "temporalPrecision": "EXACT" if precision >= 11 else "APPROXIMATE",
            "temporalCertainty": "CERTAIN" if precision >= 11 else "PROBABLE",
            "rawText": time_str,
        }

        # Build ISO date based on precision
        if precision >= 11:  # day
            m_val = int(month_str) if month_str != "00" else 1
            d_val = int(day_str) if day_str != "00" else 1
            result["start"] = _year_to_iso(year, m_val, d_val)
            result["end"] = _year_to_iso(year, m_val, d_val)
            result["precision"] = "day"
            result["certainty"] = "exact"
        elif precision == 10:  # month
            m_val = int(month_str) if month_str != "00" else 1
            result["start"] = _year_to_iso(year, m_val, 1)
            result["end"] = _year_to_iso(year, m_val, 28)  # safe
            result["precision"] = "month"
            result["certainty"] = "approximate"
        elif precision == 9:  # year
            result["start"] = _year_to_iso(year)
            result["end"] = _year_to_iso(year)
            result["precision"] = "year"
            result["certainty"] = "exact"
        elif precision == 8:  # decade
            decade_start = (year // 10) * 10
            result["validFrom"] = decade_start
            result["validTo"] = decade_start + 9
            result["eventDate"] = None
            result["start"] = _year_to_iso(decade_start)
            result["end"] = _year_to_iso(decade_start + 9)
            result["precision"] = "decade"
            result["certainty"] = "approximate"
        elif precision == 7:  # century
            century = (year // 100) + 1
            c_start = (century - 1) * 100
            c_end = century * 100 - 1
            result["validFrom"] = c_start
            result["validTo"] = c_end
            result["eventDate"] = None
            result["start"] = _year_to_iso(c_start)
            result["end"] = _year_to_iso(c_end)
            result["precision"] = "century"
            result["certainty"] = "approximate"
        else:
            result["start"] = _year_to_iso(year)
            result["end"] = _year_to_iso(year)
            result["precision"] = prec_label
            result["certainty"] = "ambiguous"

        return result

    return None


def _classify_temporal_kind(
    valid_from: int | None,
    valid_to: int | None,
    event_date: int | None,
    fact_type: str | None,
) -> str:
    """Classify facts into temporal kinds matching TS TemporalKind."""
    has_vf = valid_from is not None
    has_vt = valid_to is not None
    has_ed = event_date is not None

    if has_ed and not has_vf and not has_vt:
        return "POINT_EVENT"
    if has_vf and has_vt:
        if fact_type == "HISTORICAL_EVENT":
            return "DURATION_EVENT"
        if fact_type == "HISTORICAL_STATE":
            return "STATE"
        if fact_type == "HISTORICAL_PROCESS":
            return "PROCESS"
        return "DURATION_EVENT"
    if has_vf and not has_vt:
        return "PROCESS"
    if not has_vf and not has_vt and not has_ed:
        return "UNDATED_CONTEXT"
    return "STATE"


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def validate_normalization(norm: dict[str, Any]) -> list[str]:
    """Validate a temporal normalization result. Returns list of issues."""
    issues = []

    # validFrom/validTo consistency (numeric, works across BCE/CE)
    vf = norm.get("validFrom")
    vt = norm.get("validTo")
    if vf is not None and vt is not None and vf > vt:
        issues.append(f"validFrom({vf}) > validTo({vt})")

    # eventDate within validFrom-validTo range if both present
    ed = norm.get("eventDate")
    if ed is not None and vf is not None and vt is not None and not (vf <= ed <= vt):
        issues.append(f"eventDate({ed}) outside validFrom({vf})-validTo({vt})")

    # Null handling: if normalization_method is deterministic, at least
    # one temporal field should be non-null
    if norm.get("normalization_method") == "deterministic":
        if vf is None and vt is None and ed is None:
            issues.append("deterministic result has no temporal value")

    return issues


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_normalized_facts(path: Path) -> list[dict[str, Any]]:
    """Load normalized facts JSON file."""
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def load_wikidata_entity(qid: str, source_dir: Path) -> dict[str, Any] | None:
    """Load a single Wikidata entity source file."""
    path = source_dir / f"{qid}.json"
    if not path.exists():
        return None
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return None


def extract_wikidata_temporal(
    entity_data: dict[str, Any],
) -> dict[str, dict[str, Any]]:
    """Extract temporal qualifier values from a Wikidata entity's claims.

    Returns dict mapping statementId → {start, end, point} temporal info.
    """
    snapshot = entity_data.get("snapshot", {})
    claims = snapshot.get("claims", {})
    if not claims:
        return {}

    result: dict[str, dict[str, Any]] = {}
    for pid, claim_list in claims.items():
        for claim in claim_list:
            stmt_id = claim.get("id", "")
            if not stmt_id:
                continue
            qualifiers = claim.get("qualifiers", {})
            temporal_info = {}
            for qpid, qlist in qualifiers.items():
                if qpid not in TEMPORAL_QUALIFIER_PIDS:
                    continue
                for q in qlist:
                    dv = q.get("datavalue", {})
                    if dv.get("type") != "time":
                        continue
                    time_val = dv.get("value", {})
                    time_str = time_val.get("time", "")
                    prec = time_val.get("precision", 9)
                    parsed = parse_wikidata_time_value(time_str, prec)
                    if parsed:
                        if qpid == "P580":
                            temporal_info["start"] = parsed
                        elif qpid == "P582":
                            temporal_info["end"] = parsed
                        elif qpid == "P585":
                            temporal_info["point"] = parsed

            if temporal_info:
                result[stmt_id] = temporal_info

    return result


# ---------------------------------------------------------------------------
# Main processing functions
# ---------------------------------------------------------------------------

def process_wikipedia_fact(
    fact: dict[str, Any],
    stats: TemporalStats,
) -> TemporalNormalization:
    """Normalize a single Wikipedia fact."""
    temporal_hint = fact.get("temporalHint")
    valid_from = fact.get("validFrom")
    valid_to = fact.get("validTo")

    # Wikipedia facts generally have temporalHint as "start–end" range
    parsed = None
    if temporal_hint:
        parsed = parse_temporal_hint_range(temporal_hint)

    if parsed:
        stats.deterministic_counts["wikipedia_range"] += 1
        return TemporalNormalization(
            factId=fact["factId"],
            temporalKind=_classify_temporal_kind(
                parsed["validFrom"], parsed["validTo"], parsed["eventDate"],
                fact.get("factType"),
            ),
            validFrom=parsed["validFrom"],
            validTo=parsed["validTo"],
            eventDate=parsed["eventDate"],
            temporalPrecision=parsed["temporalPrecision"],
            temporalCertainty=parsed["temporalCertainty"],
            temporalSource=fact.get("temporalSource", "wikipedia"),
            rawTemporalText=temporal_hint,
            start=parsed.get("start"),
            end=parsed.get("end"),
            rawText=temporal_hint,
            precision=parsed.get("precision"),
            certainty=parsed.get("certainty"),
            calendar=None,
            normalization_method="deterministic",
        )

    # Fallback: use existing validFrom/validTo if present
    if valid_from is not None or valid_to is not None:
        stats.deterministic_counts["wikipedia_existing"] += 1
        start_iso = _year_to_iso(valid_from) if valid_from is not None else None
        end_iso = _year_to_iso(valid_to) if valid_to is not None else None
        return TemporalNormalization(
            factId=fact["factId"],
            temporalKind=_classify_temporal_kind(valid_from, valid_to, None, fact.get("factType")),
            validFrom=valid_from,
            validTo=valid_to,
            eventDate=None,
            temporalPrecision=fact.get("temporalPrecision", "UNKNOWN"),
            temporalCertainty=fact.get("temporalCertainty", "AMBIGUOUS"),
            temporalSource=fact.get("temporalSource", "wikipedia"),
            rawTemporalText=temporal_hint,
            start=start_iso,
            end=end_iso,
            rawText=temporal_hint,
            precision="year" if valid_from is not None else None,
            certainty=fact.get("temporalCertainty", "").lower() or None,
            calendar=None,
            normalization_method="deterministic",
        )

    # No temporal data
    stats.deterministic_counts["wikipedia_no_data"] += 1
    return TemporalNormalization(
        factId=fact["factId"],
        temporalKind="UNDATED_CONTEXT",
        validFrom=None, validTo=None, eventDate=None,
        temporalPrecision="UNKNOWN", temporalCertainty="UNKNOWN",
        temporalSource=fact.get("temporalSource", "wikipedia"),
        rawTemporalText=temporal_hint,
        start=None, end=None, rawText=temporal_hint,
        precision=None, certainty=None, calendar=None,
        normalization_method="unresolved",
    )


def process_ohm_fact(
    fact: dict[str, Any],
    stats: TemporalStats,
) -> TemporalNormalization:
    """Normalize a single OHM fact."""
    # OHM facts have unresolvedFields: ["start_date"]
    # No temporal data available in the normalized output
    # Could try reading source file, but 0/1326 features had startDate
    return TemporalNormalization(
        factId=fact["factId"],
        temporalKind="UNDATED_CONTEXT",
        validFrom=None, validTo=None, eventDate=None,
        temporalPrecision="UNKNOWN", temporalCertainty="UNKNOWN",
        temporalSource="ohm",
        rawTemporalText=None,
        start=None, end=None, rawText=None,
        precision=None, certainty=None, calendar=None,
        normalization_method="unresolved",
    )


def process_wikidata_fact(
    fact: dict[str, Any],
    stats: TemporalStats,
    wd_temporal_cache: dict[str, dict[str, dict[str, Any]]],
) -> TemporalNormalization:
    """Normalize a single Wikidata fact.

    Looks up temporal qualifiers from the Wikidata source file cache.
    """
    subject_id = fact.get("subjectEntityId", "")  # e.g. "Q1000"
    stmt_id = fact.get("sourceStatementId", "")  # UUID statement ID
    valid_from = fact.get("validFrom")
    valid_to = fact.get("validTo")
    event_date = fact.get("eventDate")

    # First check if this fact already has temporal values populated
    if valid_from is not None or valid_to is not None or event_date is not None:
        start_iso = _year_to_iso(valid_from) if valid_from is not None else None
        end_iso = _year_to_iso(valid_to) if valid_to is not None else None
        ed_iso = _year_to_iso(event_date) if event_date is not None else None
        stats.deterministic_counts["wikidata_existing"] += 1
        return TemporalNormalization(
            factId=fact["factId"],
            temporalKind=_classify_temporal_kind(valid_from, valid_to, event_date, fact.get("factType")),
            validFrom=valid_from,
            validTo=valid_to,
            eventDate=event_date,
            temporalPrecision=fact.get("temporalPrecision", "EXACT"),
            temporalCertainty=fact.get("temporalCertainty", "CERTAIN"),
            temporalSource="wikidata",
            rawTemporalText=fact.get("temporalHint"),
            start=ed_iso or start_iso,
            end=ed_iso or end_iso,
            rawText=fact.get("temporalHint"),
            precision="year" if event_date is not None else None,
            certainty=None,
            calendar=None,
            normalization_method="deterministic",
        )

    # Check temporal cache from source files
    if stmt_id and subject_id in wd_temporal_cache:
        tcache = wd_temporal_cache[subject_id]
        tinfo = tcache.get(stmt_id)
        if tinfo:
            # Use the point/start/end from qualifiers
            p = tinfo.get("point") or tinfo.get("start")
            if p:
                stats.deterministic_counts["wikidata_qualifier"] += 1
                return TemporalNormalization(
                    factId=fact["factId"],
                    temporalKind=_classify_temporal_kind(
                        p.get("validFrom"), p.get("validTo"), p.get("eventDate"),
                        fact.get("factType"),
                    ),
                    validFrom=p.get("validFrom"),
                    validTo=p.get("validTo"),
                    eventDate=p.get("eventDate"),
                    temporalPrecision=p.get("temporalPrecision", "APPROXIMATE"),
                    temporalCertainty=p.get("temporalCertainty", "PROBABLE"),
                    temporalSource="wikidata",
                    rawTemporalText=p.get("rawText"),
                    start=p.get("start"),
                    end=p.get("end"),
                    rawText=p.get("rawText"),
                    precision=p.get("precision"),
                    certainty=p.get("certainty"),
                    calendar="gregorian",
                    normalization_method="deterministic",
                )

    # No temporal data
    stats.deterministic_counts["wikidata_no_data"] += 1
    return TemporalNormalization(
        factId=fact["factId"],
        temporalKind="UNDATED_CONTEXT",
        validFrom=None, validTo=None, eventDate=None,
        temporalPrecision="UNKNOWN", temporalCertainty="UNKNOWN",
        temporalSource="wikidata",
        rawTemporalText=None,
        start=None, end=None, rawText=None,
        precision=None, certainty=None, calendar=None,
        normalization_method="unresolved",
    )


def process_all_facts(
    wikipedia_facts: list[dict],
    ohm_facts: list[dict],
    wikidata_facts: list[dict],
    wd_temporal_cache: dict[str, dict[str, dict[str, Any]]],
    sample_size: int | None = None,
) -> tuple[list[TemporalNormalization], list[TemporalNormalization], TemporalStats]:
    """Process all facts from all three sources."""
    stats = TemporalStats()
    results: list[TemporalNormalization] = []
    unresolved: list[TemporalNormalization] = []

    # Process Wikipedia facts
    source_label = "wikipedia"
    source_facts = wikipedia_facts
    if sample_size:
        source_facts = source_facts[:sample_size]
    stats.source_counts[source_label] = len(source_facts)

    for fact in source_facts:
        norm = process_wikipedia_fact(fact, stats)
        results.append(norm)
        if norm.normalization_method == "unresolved":
            unresolved.append(norm)

    # Process OHM facts
    source_label = "ohm"
    source_facts = ohm_facts
    if sample_size:
        source_facts = source_facts[:sample_size]
    stats.source_counts[source_label] = len(source_facts)

    for fact in source_facts:
        norm = process_ohm_fact(fact, stats)
        results.append(norm)
        if norm.normalization_method == "unresolved":
            unresolved.append(norm)

    # Process Wikidata facts
    source_label = "wikidata"
    source_facts = wikidata_facts
    if sample_size:
        source_facts = source_facts[:sample_size]
    stats.source_counts[source_label] = len(source_facts)

    for fact in source_facts:
        norm = process_wikidata_fact(fact, stats, wd_temporal_cache)
        results.append(norm)
        if norm.normalization_method == "unresolved":
            unresolved.append(norm)

    # Compute stats
    stats.total_input_facts = sum(stats.source_counts.values())
    stats.facts_with_temporal_info = stats.total_input_facts - len(unresolved)
    stats.deterministic_normalized = sum(
        c for key, c in stats.deterministic_counts.items()
        if key != "no_data" and not key.endswith("_no_data")
    )
    stats.final_unresolved = len(unresolved)

    return results, unresolved, stats


def build_wikidata_temporal_cache(
    wikidata_facts: list[dict],
    source_dir: Path,
    sample_size: int | None = None,
) -> dict[str, dict[str, dict[str, Any]]]:
    """Build a cache of temporal qualifiers from Wikidata source files.

    Returns dict mapping QID → {statementId → temporal_info}
    """
    cache: dict[str, dict[str, dict[str, Any]]] = {}
    qids_seen: set[str] = set()

    # Collect unique QIDs from facts
    for fact in wikidata_facts:
        qid = fact.get("subjectEntityId", "")
        if qid and qid.startswith("Q"):
            qids_seen.add(qid)

    qids_list = sorted(qids_seen)
    if sample_size:
        qids_list = qids_list[:sample_size]

    print(f"  Loading {len(qids_list)} Wikidata entities for temporal qualifier lookup...")
    loaded = 0
    for qid in qids_list:
        entity = load_wikidata_entity(qid, source_dir)
        if entity:
            temporal_map = extract_wikidata_temporal(entity)
            if temporal_map:
                cache[qid] = temporal_map
        loaded += 1
        if loaded % 200 == 0:
            print(f"    ...{loaded}/{len(qids_list)} entities scanned")

    total_qualifier_entries = sum(len(v) for v in cache.values())
    print(f"  Found {total_qualifier_entries} temporal qualifier entries across {len(cache)} entities")
    return cache


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------

def write_output(
    results: list[TemporalNormalization],
    unresolved: list[TemporalNormalization],
    output_path: Path,
    unresolved_path: Path,
) -> None:
    """Write normalized and unresolved output files."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    unresolved_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump([r.to_dict() for r in results], f, ensure_ascii=False, indent=2)
    print(f"  Written: {output_path} ({len(results)} records)")

    with open(unresolved_path, 'w', encoding='utf-8') as f:
        json.dump([r.to_dict() for r in unresolved], f, ensure_ascii=False, indent=2)
    print(f"  Written: {unresolved_path} ({len(unresolved)} records)")


def print_summary(stats: TemporalStats) -> str:
    """Print and return execution summary."""
    lines = [
        "=" * 60,
        "STEP 07 — TEMPORAL NORMALIZATION EXECUTION SUMMARY",
        "=" * 60,
        "",
        f"Total input facts:          {stats.total_input_facts:>8,}",
        f"  wikipedia:                {stats.source_counts.get('wikipedia', 0):>8,}",
        f"  ohm:                     {stats.source_counts.get('ohm', 0):>8,}",
        f"  wikidata:                {stats.source_counts.get('wikidata', 0):>8,}",
        "",
        f"Facts with temporal info:  {stats.facts_with_temporal_info:>8,}",
        f"  deterministic normalized:{stats.deterministic_normalized:>8,}  ({stats.deterministic_normalized / max(stats.total_input_facts, 1) * 100:.1f}%)",
        f"  final unresolved:        {stats.final_unresolved:>8,}  ({stats.final_unresolved / max(stats.total_input_facts, 1) * 100:.1f}%)",
        "",
        "Deterministic breakdown:",
    ]

    for key, count in sorted(stats.deterministic_counts.items()):
        lines.append(f"  {key:35s} {count:>8,}")

    if stats.llm_total_processing_time > 0:
        lines.extend([
            "",
            f"Sent to Local Qwen:        {stats.sent_to_llm:>8,}",
            f"  Qwen success:            {stats.llm_success:>8,}",
            f"  Qwen validation failure: {stats.llm_validation_failures:>8,}",
            f"Cache hits (Qwen):         {stats.duplicate_llm_calls_avoided_by_cache:>8,}",
            f"Qwen avg response time:   {stats.llm_average_response_time:.2f}s",
            f"Qwen total processing:    {stats.llm_total_processing_time:.1f}s",
        ])

    lines.extend([
        "",
        f"Failed:                      {stats.failed:>8,}",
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
        description="Step 07 — Temporal Normalization",
    )
    parser.add_argument(
        "--sources", nargs="*",
        default=[str(p) for p in DEFAULT_SOURCES],
        help="Step 06 normalized fact files (default: wikipedia, ohm, wikidata)",
    )
    parser.add_argument(
        "--output", default=str(DEFAULT_OUTPUT),
        help="Output path for normalized temporal data",
    )
    parser.add_argument(
        "--unresolved-output", default=str(DEFAULT_UNRESOLVED_OUTPUT),
        help="Output path for unresolved temporal data",
    )
    parser.add_argument(
        "--llm-output", default=str(DEFAULT_LLM_OUTPUT),
        help="Output path for LLM-assisted temporal data",
    )
    parser.add_argument(
        "--ohm-source-dir", default=str(DEFAULT_OHM_SOURCE_DIR),
        help="OHM source data directory",
    )
    parser.add_argument(
        "--wd-source-dir", default=str(DEFAULT_WD_SOURCE_DIR),
        help="Wikidata source data directory",
    )
    parser.add_argument(
        "--sample", type=int, default=None,
        help="Process only first N facts from each source (sample mode)",
    )
    parser.add_argument(
        "--skip-wd-cache", action="store_true",
        help="Skip building Wikidata temporal cache (faster, less complete)",
    )

    args = parser.parse_args()

    start_time = time.time()
    print(f"Step 07 Temporal Normalization — started {datetime.now(timezone.utc).isoformat()}")
    print()

    # 1. Load Step 06 facts
    print("Loading Step 06 normalized facts...")
    source_paths = [Path(s) for s in args.sources]
    wikipedia_facts = load_normalized_facts(source_paths[0])
    ohm_facts = load_normalized_facts(source_paths[1])
    wikidata_facts = load_normalized_facts(source_paths[2])
    print(f"  wikipedia: {len(wikipedia_facts):,} facts")
    print(f"  ohm:       {len(ohm_facts):,} facts")
    print(f"  wikidata:  {len(wikidata_facts):,} facts")
    print(f"  total:     {len(wikipedia_facts) + len(ohm_facts) + len(wikidata_facts):,} facts")
    print()

    # 2. Build Wikidata temporal cache (optional for sample)
    wd_temporal_cache: dict[str, dict[str, dict[str, Any]]] = {}
    if not args.skip_wd_cache:
        print("Building Wikidata temporal qualifier cache...")
        wd_source_dir = Path(args.wd_source_dir)
        wd_temporal_cache = build_wikidata_temporal_cache(
            wikidata_facts, wd_source_dir, sample_size=args.sample,
        )
        print()

    # 3. Process all facts
    print("Processing temporal normalization...")
    results, unresolved, stats = process_all_facts(
        wikipedia_facts, ohm_facts, wikidata_facts,
        wd_temporal_cache,
        sample_size=args.sample,
    )
    print(f"  {len(results)} total records processed")
    print(f"  {len(unresolved)} unresolved")
    print()

    # 4. Validate results
    print("Validating normalized results...")
    all_issues = []
    for r in results:
        issues = validate_normalization(r.to_dict())
        all_issues.extend(issues)
    if all_issues:
        print(f"  WARNING: {len(all_issues)} validation issues found")
        for issue in all_issues[:20]:
            print(f"    {issue}")
    else:
        print("  All results pass validation ✓")
    print()

    # 5. Write output
    print("Writing output files...")
    write_output(
        results, unresolved,
        Path(args.output), Path(args.unresolved_output),
    )
    print()

    # 6. Print summary
    summary = print_summary(stats)
    elapsed = time.time() - start_time
    print(f"Total execution time: {elapsed:.1f}s")
    print()

    return summary


if __name__ == "__main__":
    main()