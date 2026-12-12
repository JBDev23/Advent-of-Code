from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def solve_ins(acc: int, ins: list[str]) -> int:
    new_acc = 0

    if len(ins) == 3:
        if ins[1] == "+":
            new_acc = acc + int(ins[2])
        else:
            new_acc = int(ins[0]) - acc
    else:
        condition = ins[4:]

        if condition[1] == ">":
            result = acc > int(condition[2])
        else:
            result = acc < int(condition[2])

        if result:
            return solve_ins(acc, ins[:3])
        return acc

    return new_acc


def part1(data: str) -> int:
    lines = data.splitlines()
    acc = 2026

    for line in lines:
        ins = line.split("=")[1].split()
        acc = solve_ins(acc, ins)

    return acc


def reverse_ins(start: int, end: int, ins: list[str]) -> list[tuple[int, int]]:
    if len(ins) == 3:
        if ins[1] == "+":
            return [(start - int(ins[2]), end - int(ins[2]))]
        else:
            return [(int(ins[0]) - end, int(ins[0]) - start)]
    else:
        condition = ins[4:]
        threshold = int(condition[2])
        candidates: list[tuple[int, int]] = []

        if condition[1] == ">":
            a, b = start, min(end, threshold)
            if a <= b:
                candidates.append((a, b))

            for new_start, new_end in reverse_ins(start, end, ins[:3]):
                a, b = max(new_start, threshold + 1), new_end
                if a <= b:
                    candidates.append((a, b))
        else:
            a, b = max(start, threshold), end
            if a <= b:
                candidates.append((a, b))

            for new_start, new_end in reverse_ins(start, end, ins[:3]):
                a, b = new_start, min(new_end, threshold - 1)
                if a <= b:
                    candidates.append((a, b))

        return candidates


def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not intervals:
        return []

    intervals.sort()
    merged = [intervals[0]]

    for start, end in intervals[1:]:
        last_start, last_end = merged[-1]

        if start <= last_end + 1:
            merged[-1] = (last_start, max(last_end, end))
        else:
            merged.append((start, end))

    return merged


def part2(data: str) -> int:
    lines = data.splitlines()
    lines.reverse()

    valid_intervals: list[tuple[int, int]] = [(2026, 2026)]

    for line in lines:
        new_valid_intervals: list[tuple[int, int]] = []
        ins = line.split("=")[1].split()

        for start, end in valid_intervals:
            new_valid_intervals.extend(reverse_ins(start, end, ins))

        valid_intervals = merge_intervals(new_valid_intervals)

    return sum(end - start + 1 for start, end in valid_intervals)


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
