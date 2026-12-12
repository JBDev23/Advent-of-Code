from fractions import Fraction
from pathlib import Path
from typing import Literal

BASE_DIR = Path(__file__).parent

Rule = (
    tuple[Literal["at"], int, int]
    | tuple[Literal["offset"], int, int, str]
    | tuple[Literal["between"], str, str]
)


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def find_shovel(
    cache: dict[str, tuple[int, int]],
    rules: dict[str, Rule],
    location: str,
) -> tuple[int, int]:
    if location in cache:
        return cache[location]
    rule = rules[location]

    if rule[0] == "at":
        res = (rule[1], rule[2])
    elif rule[0] == "offset":
        ref = rule[3]
        ref_x, ref_y = find_shovel(cache, rules, ref)
        res = (ref_x + rule[1], ref_y + rule[2])
    else:
        ref1 = rule[1]
        ref2 = rule[2]
        ref_x1, ref_y1 = find_shovel(cache, rules, ref1)
        ref_x2, ref_y2 = find_shovel(cache, rules, ref2)

        res = ((ref_x1 + ref_x2) // 2, (ref_y1 + ref_y2) // 2)

    cache[location] = res
    return res


def part1(data: str) -> tuple[int, int] | None:
    lines = data.splitlines()

    rules: dict[str, Rule] = {}
    cache: dict[str, tuple[int, int]] = {}

    for line in lines:
        parts = line.split()

        if len(parts) == 4:
            key = parts[0]
            x, y = map(int, parts[3].split(","))
            rules[key] = ("at", x, y)
            cache[key] = (x, y)
        elif len(parts) == 5:
            key = parts[0]
            dx, dy = map(int, parts[2].split(","))
            reference = parts[4]
            rules[key] = ("offset", dx, dy, reference)
        elif len(parts) == 6:
            key = parts[0]
            ref1 = parts[3]
            ref2 = parts[5]
            rules[key] = ("between", ref1, ref2)

    if "SHOVEL" not in cache:
        return find_shovel(cache, rules, "SHOVEL")

    return None


def part2(data: str) -> tuple[int, int] | None:
    pivots: dict[str, tuple[dict[str, Fraction], Fraction, Fraction]] = {}

    for line in data.splitlines():
        parts = line.split()
        coeffs: dict[str, Fraction] = {}

        if len(parts) == 4:
            key = parts[0]
            x, y = map(int, parts[3].split(","))
            coeffs[key] = Fraction(1)
            rx, ry = Fraction(x), Fraction(y)
        elif len(parts) == 5:
            key = parts[0]
            dx, dy = map(int, parts[2].split(","))
            ref = parts[4]
            coeffs[key] = coeffs.get(key, Fraction(0)) + 1
            coeffs[ref] = coeffs.get(ref, Fraction(0)) - 1
            rx, ry = Fraction(dx), Fraction(dy)
        elif len(parts) == 6:
            key = parts[0]
            ref1, ref2 = parts[3], parts[5]
            coeffs[key] = coeffs.get(key, Fraction(0)) + 2
            coeffs[ref1] = coeffs.get(ref1, Fraction(0)) - 1
            coeffs[ref2] = coeffs.get(ref2, Fraction(0)) - 1
            rx, ry = Fraction(0), Fraction(0)
        else:
            continue

        # Remove zero coefficients
        coeffs = {v: c for v, c in coeffs.items() if c != 0}

        # 1. Eliminate variables that are already pivots
        for v in list(coeffs.keys()):
            if v in pivots:
                factor = coeffs.pop(v)
                p_coeffs, p_rx, p_ry = pivots[v]
                for pv, pc in p_coeffs.items():
                    if pv == v:
                        continue
                    new_c = coeffs.get(pv, Fraction(0)) - factor * pc
                    if new_c == 0:
                        coeffs.pop(pv, None)
                    else:
                        coeffs[pv] = new_c
                rx -= factor * p_rx
                ry -= factor * p_ry

        if not coeffs:
            continue

        # 2. Choose pivot (avoid "X" while another variable is available)
        pivot = next((v for v in coeffs if v != "X"), "X")
        p_val = coeffs[pivot]

        # Normalize so the pivot coefficient is 1
        coeffs = {v: c / p_val for v, c in coeffs.items()}
        rx /= p_val
        ry /= p_val

        # 3. Substitute the new pivot into all stored equations
        for existing_v, (e_coeffs, e_rx, e_ry) in list(pivots.items()):
            if pivot in e_coeffs:
                factor = e_coeffs.pop(pivot)
                for pv, pc in coeffs.items():
                    if pv == pivot:
                        continue
                    new_c = e_coeffs.get(pv, Fraction(0)) - factor * pc
                    if new_c == 0:
                        e_coeffs.pop(pv, None)
                    else:
                        e_coeffs[pv] = new_c
                pivots[existing_v] = (e_coeffs, e_rx - factor * rx, e_ry - factor * ry)

        pivots[pivot] = (coeffs, rx, ry)

    if "X" in pivots:
        x_coeffs, rx, ry = pivots["X"]
        if len(x_coeffs) == 1:
            return (int(rx), int(ry))

    return None


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
