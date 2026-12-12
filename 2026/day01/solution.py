from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> int:
    lines = data.split()
    counts: dict[str, int] = {}

    for line in lines:
        counts[line] = counts.get(line, 0) + 1

    sorted_counts = sorted(counts.items(), key=lambda item: item[1], reverse=True)
    return int(sorted_counts[0][0]) * int(sorted_counts[1][0]) * int(sorted_counts[2][0])


def part2(data: str) -> int:
    lines = data.split()
    counts: dict[str, int] = {}

    for line in lines:
        counts[line] = counts.get(line, 0) + 1

    sorted_counts = sorted(counts.items(), key=lambda item: item[1])
    return int(sorted_counts[0][0]) * int(sorted_counts[1][0]) * int(sorted_counts[2][0])


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
