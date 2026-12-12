from collections import deque
from heapq import heappop, heappush
from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


directions: set[tuple[int, int]] = {
    (-1, 0),
    (1, 0),
    (0, -1),
    (0, 1),
}


def part1(data: str) -> int:
    regions = data.strip().split("\n\n")
    total_dist = 1

    for region in regions:
        grid = [list(line) for line in region.strip().splitlines()]
        rows = len(grid)
        cols = len(grid[0])
        region_dist = 0

        robots: set[tuple[int, int]] = set()
        for i in range(rows):
            for j in range(cols):
                if grid[i][j] == "@":
                    robots.add((i, j))

        for robot in robots:
            queue: deque[tuple[int, int, int]] = deque([(robot[0], robot[1], 0)])
            visited: set[tuple[int, int]] = {robot}

            while queue:
                i, j, dist = queue.popleft()
                if grid[i][j] == "S":
                    region_dist += dist
                    break

                for dr, dc in directions:
                    ni, nj = i + dr, j + dc
                    if (
                        0 <= ni < rows
                        and 0 <= nj < cols
                        and grid[ni][nj] != "#"
                        and (ni, nj) not in visited
                    ):
                        queue.append((ni, nj, dist + 1))
                        visited.add((ni, nj))

        total_dist *= region_dist

    return total_dist


def part2(data: str) -> int:
    regions = data.strip().split("\n\n")
    total_dist = 1

    for region in regions:
        grid = [list(line) for line in region.strip().splitlines()]
        rows = len(grid)
        cols = len(grid[0])
        region_dist = 0

        shelters: deque[tuple[int, int, int]] = deque()
        dist_to_shelter: dict[tuple[int, int], int] = {}
        robot_list: list[tuple[int, int]] = []

        for i in range(rows):
            for j in range(cols):
                if grid[i][j] == "@":
                    robot_list.append((i, j))
                elif grid[i][j] == "S":
                    shelters.append((i, j, 0))
                    dist_to_shelter[(i, j)] = 0

        while shelters:
            i, j, dist = shelters.popleft()
            for dr, dc in directions:
                ni, nj = i + dr, j + dc
                if (
                    0 <= ni < rows
                    and 0 <= nj < cols
                    and grid[ni][nj] != "#"
                    and (ni, nj) not in dist_to_shelter
                ):
                    dist_to_shelter[(ni, nj)] = dist + 1
                    shelters.append((ni, nj, dist + 1))

        initial_robots = tuple(robot_list)
        visited: set[tuple[tuple[int, int], ...]] = set()
        initial_h = max(dist_to_shelter[pos] for pos in initial_robots)
        heap: list[tuple[int, int, int, tuple[tuple[int, int], ...]]] = [
            (initial_h, initial_h, 0, initial_robots)
        ]

        while heap:
            _, h, g, robots = heappop(heap)
            if robots in visited:
                continue
            visited.add(robots)

            if h == 0:
                region_dist = g
                break

            for dr, dc in directions:
                new_robots: list[tuple[int, int]] = []
                for i, j in robots:
                    ni, nj = i + dr, j + dc
                    if 0 <= ni < rows and 0 <= nj < cols and grid[ni][nj] != "#":
                        new_robots.append((ni, nj))
                    else:
                        new_robots.append((i, j))

                next_state = tuple(new_robots)
                if next_state not in visited:
                    new_g = g + 1
                    new_h = max(dist_to_shelter[pos] for pos in next_state)
                    new_f = new_g + new_h
                    heappush(heap, (new_f, new_h, new_g, next_state))

        total_dist *= region_dist

    return total_dist


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
