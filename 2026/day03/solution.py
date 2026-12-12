from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> int:
    grid = data.splitlines()
    rows = len(grid)
    cols = len(grid[0])

    count = 0
    for y in range(rows):
        for x in range(cols):
            if grid[y][x] == "#":
                max_d = min(cols - x, rows - y)
                for d in range(1, max_d):
                    if (
                        grid[y][x + d] == "#"
                        and grid[y + d][x] == "#"
                        and grid[y + d][x + d] == "#"
                    ):
                        count += 1

    return count


def part2(data: str) -> int:
    grid = data.splitlines()
    rows = len(grid)
    cols = len(grid[0])

    points: set[tuple[int, int]] = set()
    point_list: list[tuple[int, int]] = []
    for y in range(rows):
        for x in range(cols):
            if grid[y][x] == "#":
                points.add((x, y))
                point_list.append((x, y))

    count = 0
    for i in range(len(point_list)):
        x1, y1 = point_list[i]

        for j in range(i + 1, len(point_list)):
            x2, y2 = point_list[j]
            dx = x2 - x1
            dy = y2 - y1

            if dx > 0 and dy >= 0:
                if (x1 - dy, y1 + dx) in points and (x2 - dy, y2 + dx) in points:
                    count += 1

    return count


if __name__ == "__main__":
    data = read_input("example.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
