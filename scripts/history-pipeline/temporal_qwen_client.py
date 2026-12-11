#!/usr/bin/env python3
"""
Project Alexandria — Step 07 Local Qwen Temporal Fallback Client

Optional LLM-based fallback for unresolved temporal expressions.
Caller (07_normalize_temporal.py) uses this only when deterministic
parsing fails AND the expression is a short natural-language temporal
description.

Design:
- Each request sends only ONE unresolved expression + minimal context
- Uses /no_think to suppress reasoning output
- JSON-only response parsing
- Duplicate-expression cache (in-memory)
- Limited retry (2 attempts)
- Server unavailable is handled gracefully — caller continues

Usage:
    from temporal_qwen_client import QwenClient
    client = QwenClient()
    result = client.normalize("late 11th century")
    # result is dict or None on failure

Server must be running separately:
    llama-server --model Qwen3-8B-Q4_K_M.gguf --port 8080
"""

from __future__ import annotations

import json
import time
from typing import Any
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------

DEFAULT_API_URL = "http://127.0.0.1:8080/v1/chat/completions"
DEFAULT_HEALTH_URL = "http://127.0.0.1:8080/health"
DEFAULT_TIMEOUT = 30  # seconds
DEFAULT_MAX_RETRIES = 2

# ---------------------------------------------------------------------------
# Qwen Client
# ---------------------------------------------------------------------------

class QwenClient:
    """Local Qwen3-8B client for temporal normalization fallback."""

    def __init__(
        self,
        api_url: str = DEFAULT_API_URL,
        health_url: str = DEFAULT_HEALTH_URL,
        timeout: int = DEFAULT_TIMEOUT,
        max_retries: int = DEFAULT_MAX_RETRIES,
    ):
        self.api_url = api_url
        self.health_url = health_url
        self.timeout = timeout
        self.max_retries = max_retries
        self._cache: dict[str, dict[str, Any]] = {}
        self._stats = {
            "total_calls": 0,
            "cache_hits": 0,
            "successes": 0,
            "failures": 0,
            "total_time": 0.0,
        }

    # ------------------------------------------------------------------
    # Health check
    # ------------------------------------------------------------------

    def check_health(self) -> bool:
        """Check if the Qwen server is running."""
        try:
            req = Request(self.health_url, method="GET")
            with urlopen(req, timeout=5) as resp:
                body = resp.read().decode()
                data = json.loads(body)
                return data.get("status") == "ok" or resp.status == 200
        except (URLError, HTTPError, json.JSONDecodeError, OSError):
            return False

    # ------------------------------------------------------------------
    # Normalize a single expression
    # ------------------------------------------------------------------

    def normalize(
        self,
        expression: str,
        context: str | None = None,
        max_tokens: int = 128,
    ) -> dict[str, Any] | None:
        """Send one temporal expression to Local Qwen for normalization.

        Args:
            expression: The raw temporal expression (short, <200 chars).
            context: Optional minimal context (factId, entityId, surrounding).
            max_tokens: Max response tokens.

        Returns:
            Parsed JSON dict or None on failure.
        """
        # Check cache first
        cache_key = expression.strip().lower()
        if cache_key in self._cache:
            self._stats["cache_hits"] += 1
            return dict(self._cache[cache_key])  # return copy

        self._stats["total_calls"] += 1

        # Build prompt — short and focused
        system_msg = (
            "You are a historical temporal expression normalizer. "
            "Return ONLY valid JSON. No explanation, no markdown.\n"
            "/no_think"
        )

        user_content = f"Normalize this historical temporal expression to JSON:\nExpression: {expression}"
        if context:
            # Only include essential context (factId, entityId)
            # Clip context to 150 chars max
            ctx_short = context[:150]
            user_content += f"\nContext: {ctx_short}"

        user_content += (
            '\n\nRespond with JSON: {"start": "YYYY-MM-DD" or null, '
            '"end": "YYYY-MM-DD" or null, '
            '"precision": "year"|"month"|"day"|"century"|"decade"|"range"|"approximate_period"|"unknown", '
            '"certainty": "exact"|"approximate"|"ambiguous"|"unknown", '
            '"confidence": 0.0-1.0}'
            '\nFor BCE dates, use negative year, e.g. "-0550-01-01".'
        )

        payload = {
            "messages": [
                {"role": "system", "content": system_msg},
                {"role": "user", "content": user_content},
            ],
            "temperature": 0.1,
            "max_tokens": max_tokens,
        }

        # Attempt with retries
        last_error: Exception | None = None
        for attempt in range(self.max_retries + 1):
            try:
                t0 = time.time()
                body = json.dumps(payload).encode("utf-8")
                req = Request(
                    self.api_url,
                    data=body,
                    method="POST",
                    headers={"Content-Type": "application/json"},
                )
                with urlopen(req, timeout=self.timeout) as resp:
                    response_body = resp.read().decode()

                elapsed = time.time() - t0
                self._stats["total_time"] += elapsed

                # Parse response
                response_data = json.loads(response_body)
                content = (
                    response_data.get("choices", [{}])[0]
                    .get("message", {})
                    .get("content", "")
                )

                # Try to extract JSON from the response
                result = self._parse_json_response(content)
                if result:
                    self._stats["successes"] += 1
                    # Cache the result
                    self._cache[cache_key] = dict(result)
                    return result

                # Response was not valid JSON — retry
                last_error = ValueError(f"Invalid JSON in response: {content[:200]}")
                continue

            except (URLError, HTTPError) as e:
                last_error = e
                if attempt < self.max_retries:
                    time.sleep(1)
                continue
            except json.JSONDecodeError as e:
                last_error = e
                continue
            except OSError as e:
                last_error = e
                if attempt < self.max_retries:
                    time.sleep(2)
                continue

        self._stats["failures"] += 1
        return None

    # ------------------------------------------------------------------
    # JSON extraction from LLM response
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_json_response(content: str) -> dict[str, Any] | None:
        """Extract a JSON object from the response text."""
        if not content:
            return None

        # Try to find a JSON object in the text (handles markdown wrapping)
        content = content.strip()

        # Remove markdown code fences
        if content.startswith("```"):
            # Find the second ```
            end_idx = content.find("```", 3)
            if end_idx > 0:
                content = content[3:end_idx].strip()
            else:
                content = content[3:].strip()
            # Remove possible language tag
            if content.startswith("json"):
                content = content[4:].strip()

        # Try direct parse
        try:
            parsed = json.loads(content)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

        # Look for {...} in the text
        brace_start = content.find("{")
        brace_end = content.rfind("}")
        if brace_start >= 0 and brace_end > brace_start:
            try:
                parsed = json.loads(content[brace_start:brace_end + 1])
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass

        return None

    # ------------------------------------------------------------------
    # Stats & cache
    # ------------------------------------------------------------------

    @property
    def stats(self) -> dict[str, Any]:
        s = dict(self._stats)
        if s["total_calls"] > 0:
            s["avg_time"] = s["total_time"] / s["total_calls"]
        else:
            s["avg_time"] = 0.0
        s["cache_size"] = len(self._cache)
        return s

    @property
    def cache_size(self) -> int:
        return len(self._cache)

    def clear_cache(self) -> None:
        self._cache.clear()

    def validate_llm_result(
        self, result: dict[str, Any]
    ) -> list[str]:
        """Validate LLM result JSON against expected schema."""
        issues = []

        # Required fields
        for field in ("start", "end", "precision", "certainty"):
            if field not in result:
                issues.append(f"Missing field: {field}")
                return issues

        # Parse ISO start/end to compare actual years
        start, end = result.get("start"), result.get("end")

        def _parse_iso_year(iso: str | None) -> int | None:
            if not iso:
                return None
            m = __import__('re').match(r'^([+-])(\d{4,6})(?:-|$)', iso)
            if not m:
                return None
            year = int(m.group(2))
            return -year if m.group(1) == '-' else year

        sy = _parse_iso_year(start)
        ey = _parse_iso_year(end)
        if sy is not None and ey is not None and sy > ey:
            issues.append(f"start year({sy}) > end year({ey}) [{start} → {end}]")

        # Precision must be a known value
        valid_precisions = {"year", "month", "day", "century", "decade", "range", "approximate_period", "unknown"}
        if result.get("precision") not in valid_precisions:
            issues.append(f"Unknown precision: {result.get('precision')}")

        # Certainty must be known
        valid_certainties = {"exact", "approximate", "ambiguous", "unknown"}
        if result.get("certainty") not in valid_certainties:
            issues.append(f"Unknown certainty: {result.get('certainty')}")

        # Confidence 0-1
        conf = result.get("confidence", 1.0)
        if not isinstance(conf, (int, float)) or conf < 0 or conf > 1:
            issues.append(f"Invalid confidence: {conf}")

        return issues


# ---------------------------------------------------------------------------
# Quick test
# ---------------------------------------------------------------------------

def main():
    """Quick connectivity/functionality test."""
    import sys

    client = QwenClient()

    print(f"Checking Qwen server at {client.health_url}...")
    healthy = client.check_health()
    if not healthy:
        print("  Server NOT available — skipping test.")
        print("  Start with: llama-server --model Qwen3-8B-Q4_K_M.gguf --port 8080")
        return 1

    print("  Server is healthy ✓")
    print()

    # Test expressions
    expressions = [
        "late 11th century",
        "circa 500 BC",
        "shortly after the Norman conquest",
        "during the latter part of Henry II's reign",
    ]

    for expr in expressions:
        print(f"Normalizing: '{expr}'")
        result = client.normalize(expr)
        if result:
            print(f"  Result: {json.dumps(result, indent=4)}")
            issues = client.validate_llm_result(result)
            if issues:
                print(f"  Validation issues: {issues}")
            else:
                print(f"  Validation: OK ✓")
        else:
            print("  Failed to normalize")
        print()

    print(f"Stats: {json.dumps(client.stats, indent=2)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())