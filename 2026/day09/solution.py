from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


directions: dict[str, tuple[int, int]] = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}

tiles: dict[str, set[str]] = {
    "|": {"U", "D"},
    "-": {"L", "R"},
    "F": {"D", "R"},
    "7": {"D", "L"},
    "L": {"U", "R"},
    "J": {"U", "L"},
}

opposite: dict[str, str] = {
    "U": "D",
    "D": "U",
    "L": "R",
    "R": "L",
}

times: dict[str, int] = {
    "|": 2,
    "-": 3,
    "F": 5,
    "7": 7,
    "L": 11,
    "J": 13,
}


def evaluate_cell(grid: list[list[str]], i: int, j: int) -> tuple[set[str], set[str]]:
    rows = len(grid)
    cols = len(grid[0])
    forbidden: set[str] = set()
    required: set[str] = set()

    for d, (dr, dc) in directions.items():
        ni, nj = i + dr, j + dc
        if 0 <= ni < rows and 0 <= nj < cols:
            neighbor = grid[ni][nj]
            if neighbor in tiles:
                if opposite[d] in tiles[neighbor]:
                    required.add(d)
                else:
                    forbidden.add(d)
            elif neighbor == "#":
                forbidden.add(d)
        else:
            forbidden.add(d)

    possible = {
        tile
        for tile, dirs in tiles.items()
        if required.issubset(dirs) and forbidden.isdisjoint(dirs)
    }
    return possible, required


def simplify_circuit(grid: list[list[str]]) -> list[list[str]]:
    while True:
        changed = False
        for i, row in enumerate(grid):
            for j, value in enumerate(row):
                if value == ".":
                    possible, _ = evaluate_cell(grid, i, j)
                    if len(possible) == 1:
                        grid[i][j] = possible.pop()
                        changed = True
        if not changed:
            break
    return grid


def calculate_time(grid: list[list[str]]) -> int:
    print_time = 0
    for i, row in enumerate(grid):
        for j, tile in enumerate(row):
            if tile in times:
                factor = 1 + i + j * 1000
                print_time += factor * times[tile]
    return print_time


def part1(data: str) -> int:
    grid = [list(line) for line in data.strip().splitlines()]
    simplify_circuit(grid)
    return calculate_time(grid)


def propagate_and_find_mrv(
    grid: list[list[str]], total_valid: int
) -> tuple[str, tuple[int, int] | None, set[str] | None]:
    rows = len(grid)
    cols = len(grid[0])

    queue = [
        (i, j) for i, row in enumerate(grid) for j, val in enumerate(row) if val == "."
    ]

    while queue:
        i, j = queue.pop()
        if grid[i][j] == ".":
            possible, _ = evaluate_cell(grid, i, j)
            if len(possible) == 0:
                return "ERROR", None, None
            elif len(possible) == 1:
                grid[i][j] = possible.pop()
                for dr, dc in directions.values():
                    ni, nj = i + dr, j + dc
                    if 0 <= ni < rows and 0 <= nj < cols and grid[ni][nj] == ".":
                        queue.append((ni, nj))

    best_cell: tuple[int, int] | None = None
    best_options: set[str] | None = None
    best_score: tuple[int, int] | None = None

    for i, row in enumerate(grid):
        for j, value in enumerate(row):
            if value == ".":
                possible, required = evaluate_cell(grid, i, j)
                if len(possible) == 0:
                    return "ERROR", None, None

                score = (len(possible), -len(required))
                if best_score is None or score < best_score:
                    best_cell = (i, j)
                    best_options = possible
                    best_score = score

    if best_cell is None:
        return "COMPLETE", None, None

    visited: set[tuple[int, int]] = set()
    for i, row in enumerate(grid):
        for j, piece in enumerate(row):
            if piece in tiles and (i, j) not in visited:
                pending = [(i, j)]
                visited.add((i, j))
                is_open = False

                while pending:
                    ci, cj = pending.pop()
                    for d in tiles[grid[ci][cj]]:
                        dr, dc = directions[d]
                        ni, nj = ci + dr, cj + dc
                        neighbor = grid[ni][nj]

                        if neighbor == ".":
                            is_open = True
                        elif neighbor in tiles and (ni, nj) not in visited:
                            visited.add((ni, nj))
                            pending.append((ni, nj))

                if not is_open:
                    return "ERROR", None, None

    visited_dots: set[tuple[int, int]] = set()
    for i, row in enumerate(grid):
        for j, value in enumerate(row):
            if value == "." and (i, j) not in visited_dots:
                pending = [(i, j)]
                visited_dots.add((i, j))
                ports = 0

                while pending:
                    ci, cj = pending.pop()
                    for d, (dr, dc) in directions.items():
                        ni, nj = ci + dr, cj + dc
                        if 0 <= ni < rows and 0 <= nj < cols:
                            neighbor = grid[ni][nj]
                            if neighbor == "." and (ni, nj) not in visited_dots:
                                visited_dots.add((ni, nj))
                                pending.append((ni, nj))
                            elif neighbor in tiles and opposite[d] in tiles[neighbor]:
                                ports += 1

                if ports == 0 or ports % 2 != 0:
                    return "ERROR", None, None

    start: tuple[int, int] | None = None
    for i, row in enumerate(grid):
        for j, val in enumerate(row):
            if val != "#":
                start = (i, j)
                break
        if start:
            break

    if start is None:
        return "ERROR", None, None

    reached = {start}
    pending = [start]
    while pending:
        ci, cj = pending.pop()
        current_tile = grid[ci][cj]
        dirs = tiles[current_tile] if current_tile in tiles else directions
        for d in dirs:
            dr, dc = directions[d]
            ni, nj = ci + dr, cj + dc
            if 0 <= ni < rows and 0 <= nj < cols and (ni, nj) not in reached:
                neighbor = grid[ni][nj]
                if neighbor == "." or (neighbor in tiles and opposite[d] in tiles[neighbor]):
                    reached.add((ni, nj))
                    pending.append((ni, nj))

    if len(reached) < total_valid:
        return "ERROR", None, None

    return "BRANCH", best_cell, best_options


def is_single_circuit(grid: list[list[str]], total_valid: int) -> bool:
    start: tuple[int, int] | None = None
    for i, row in enumerate(grid):
        for j, val in enumerate(row):
            if val != "#":
                start = (i, j)
                break
        if start:
            break

    if start is None:
        return False

    symbol = grid[start[0]][start[1]]
    exit_dir = next(iter(tiles[symbol]))
    dr, dc = directions[exit_dir]
    current = (start[0] + dr, start[1] + dc)
    entry = opposite[exit_dir]
    count = 1

    while True:
        count += 1
        symbol = grid[current[0]][current[1]]
        (exit_dir,) = tiles[symbol] - {entry}
        dr, dc = directions[exit_dir]
        current = (current[0] + dr, current[1] + dc)
        entry = opposite[exit_dir]

        if current == start and count > 1:
            return count == total_valid


def part2(data: str) -> int:
    grid = [list(line) for line in data.strip().splitlines()]
    total_valid = sum(1 for row in grid for val in row if val != "#")

    stack = [grid]
    solution: list[list[str]] | None = None

    while stack:
        current = stack.pop()
        status, cell, options = propagate_and_find_mrv(current, total_valid)

        if status == "BRANCH" and cell is not None and options is not None:
            for option in sorted(options):
                new_grid = [row[:] for row in current]
                new_grid[cell[0]][cell[1]] = option
                stack.append(new_grid)
        elif status == "COMPLETE":
            if is_single_circuit(current, total_valid):
                solution = current
                break

    assert solution is not None
    return calculate_time(solution)


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
