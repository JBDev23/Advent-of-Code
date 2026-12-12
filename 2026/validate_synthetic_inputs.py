"""Validation script for Advent of Code 2026 synthetic datasets (Days 01-12).

Loads each `2026/dayXX/solution.py`, runs `part1` (and `part2` when present)
against `2026/dayXX/synthetic.txt`, verifies non-trivial valid outputs and
reasonable execution times, and prints a formatted summary table.
"""

from __future__ import annotations

import importlib.util
import sys
import time
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).parent
MAX_DAY_SECONDS = 15.0


def load_solution_module(day: int) -> Any:
    sol_path = BASE_DIR / f"day{day:02d}" / "solution.py"
    spec = importlib.util.spec_from_file_location(f"aoc2026_day{day:02d}", sol_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load module from {sol_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def is_non_trivial(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return True
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        return len(value.strip()) > 0
    if isinstance(value, (list, tuple, set, dict)):
        return len(value) > 0 and all(v is not None for v in value)
    return True


def format_result(value: Any) -> str:
    if value is None:
        return "N/A"
    if isinstance(value, list) and len(value) == 1:
        return str(value[0])
    if isinstance(value, tuple):
        return f"({', '.join(str(x) for x in value)})"
    return str(value)


def format_size(byte_count: int, line_count: int) -> str:
    return f"{byte_count:,} B ({line_count:,}L)"


def validate_day_invariants(day: int, p1: Any, p2: Any) -> list[str]:
    issues: list[str] = []
    if not is_non_trivial(p1):
        issues.append(f"Part 1 result is trivial/empty: {p1!r}")
    if day != 12 and not is_non_trivial(p2):
        issues.append(f"Part 2 result is trivial/empty: {p2!r}")

    if day == 1 and p1 == p2:
        issues.append("Day 01 Part 1 and Part 2 products should differ")
    elif day == 2 and not (p2 > p1):
        issues.append(f"Day 02 Part 2 ({p2}) should exceed Part 1 ({p1})")
    elif day == 3 and not (p2 > p1):
        issues.append(f"Day 03 Part 2 ({p2}) should exceed Part 1 ({p1}) due to rotated squares")
    elif day == 4 and not (isinstance(p2, int) and p2 > 48):
        issues.append(f"Day 04 Part 2 period ({p2}) should be > 48 for raster viz")
    elif day == 5 and not (p2 > p1):
        issues.append(f"Day 05 Part 2 ({p2}) should exceed Part 1 ({p1})")
    elif day == 6:
        if not (isinstance(p1, list) and len(p1) == 1):
            issues.append(f"Day 06 Part 1 should yield a single center light, got {p1!r}")
        if not (isinstance(p2, tuple) and len(p2) == 2):
            issues.append(f"Day 06 Part 2 should yield an (x, y) tuple, got {p2!r}")
    elif day == 7:
        if not (isinstance(p1, tuple) and isinstance(p2, tuple) and p1 != p2):
            issues.append(f"Day 07 Part 1 ({p1}) and Part 2 ({p2}) should be distinct tuples")
    elif day == 8:
        if not (isinstance(p1, str) and isinstance(p2, str) and len(p1) >= 8 and len(p2) == len(p1)):
            issues.append(f"Day 08 passwords invalid: p1={p1!r}, p2={p2!r}")
    elif day == 9 and not (p2 > p1):
        issues.append(f"Day 09 Part 2 ({p2}) should exceed Part 1 ({p1})")
    elif day == 10 and not (p1 > 0 and p2 > 0):
        issues.append(f"Day 10 products must be positive: p1={p1}, p2={p2}")
    elif day == 11 and not (isinstance(p2, int) and p2 > 10):
        issues.append(f"Day 11 Part 2 should find multiple valid IDs, got {p2!r}")
    elif day == 12 and not (isinstance(p1, int) and p1 > 1000):
        issues.append(f"Day 12 Part 1 fractal distance should be large, got {p1!r}")

    return issues


def main() -> int:
    rows: list[tuple[str, str, str, str, str]] = []
    failures: list[str] = []
    total_time = 0.0

    for day in range(1, 13):
        syn_path = BASE_DIR / f"day{day:02d}" / "synthetic.txt"
        if not syn_path.exists():
            failures.append(f"Day {day:02d}: missing {syn_path}")
            continue

        raw_bytes = syn_path.stat().st_size
        raw_text = syn_path.read_text(encoding="utf-8").strip()
        line_count = len(raw_text.splitlines())
        size_str = format_size(raw_bytes, line_count)

        module = load_solution_module(day)

        t0 = time.perf_counter()
        try:
            p1 = module.part1(raw_text)
            if hasattr(module, "part2"):
                p2 = module.part2(raw_text)
                p2_str = format_result(p2)
            else:
                p2 = None
                p2_str = "N/A (epilogo)"
        except Exception as exc:
            elapsed = time.perf_counter() - t0
            failures.append(f"Day {day:02d}: raised {type(exc).__name__}: {exc}")
            rows.append((f"Day {day:02d}", size_str, "ERROR", "ERROR", f"{elapsed * 1000:.1f} ms"))
            continue

        elapsed = time.perf_counter() - t0
        total_time += elapsed

        if elapsed > MAX_DAY_SECONDS:
            failures.append(f"Day {day:02d}: too slow ({elapsed:.2f}s > {MAX_DAY_SECONDS:.1f}s)")

        issues = validate_day_invariants(day, p1, p2)
        for issue in issues:
            failures.append(f"Day {day:02d}: {issue}")

        rows.append(
            (
                f"Day {day:02d}",
                size_str,
                format_result(p1),
                p2_str,
                f"{elapsed * 1000:.1f} ms",
            )
        )

    headers = ("Day", "synthetic.txt Size", "Part 1", "Part 2", "Time")
    widths = [
        max(len(headers[i]), *(len(r[i]) for r in rows)) for i in range(len(headers))
    ]

    def fmt_row(cols: tuple[str, ...]) -> str:
        return " | ".join(
            cols[i].rjust(widths[i]) if i in (1, 4) else cols[i].ljust(widths[i])
            for i in range(len(cols))
        )

    sep = "-+-".join("-" * w for w in widths)
    print(fmt_row(headers))
    print(sep)
    for row in rows:
        print(fmt_row(row))
    print(sep)
    print(f"Total validation time: {total_time * 1000:.1f} ms")

    if failures:
        print("\nVALIDATION FAILED:")
        for msg in failures:
            print(f"  - {msg}")
        return 1

    print("\nALL 12 SYNTHETIC DATASETS PASSED VALIDATION.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
