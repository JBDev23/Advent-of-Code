from collections import defaultdict
from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> list[int]:
    connections: defaultdict[int, set[int]] = defaultdict(set)
    for line in data.split():
        origin, destinations = line.split("-")
        for num in destinations.split(","):
            connections[int(origin)].add(int(num))
            connections[int(num)].add(int(origin))

    while len(connections) > 2:
        max_neighbors = max(len(v) for v in connections.values())
        min_neighbors = min(len(v) for v in connections.values())

        if len(connections) == 4 and min_neighbors == 2:
            break

        threshold = 3 if max_neighbors == 4 else 1

        to_remove = [
            node for node, neighbors in connections.items() if len(neighbors) <= threshold
        ]

        if not to_remove:
            break

        for node in to_remove:
            neighbors = connections.pop(node)
            for neighbor in neighbors:
                connections[neighbor].discard(node)

    return list(connections.keys())


def part2(data: str) -> tuple[int, int]:
    connections: defaultdict[int, set[int]] = defaultdict(set)
    for line in data.split():
        origin, destinations = line.split("-")
        for num in destinations.split(","):
            connections[int(origin)].add(int(num))
            connections[int(num)].add(int(origin))

    coords: dict[int, tuple[int, int]] = {}
    visited: set[int] = set()
    col = 0

    for node, neighbors in connections.items():
        if len(neighbors) == 2:
            n1, _ = connections[node]
            coords = {node: (0, 0), n1: (0, 1)}
            visited = {node, n1}

            current = n1
            col = 1

            while len(connections[current]) > 2:
                current_neighbors = connections[current]

                for neighbor in current_neighbors:
                    if len(connections[neighbor]) <= 3 and neighbor not in visited:
                        col += 1
                        coords[neighbor] = (0, col)
                        visited.add(neighbor)
                        current = neighbor
                        break

            break

    width = col + 1
    rows = len(connections) // width
    grid = {pos: n for n, pos in coords.items()}

    for row in range(1, rows):
        for c in range(width):
            node_above = grid[(row - 1, c)]
            for neighbor in connections[node_above]:
                if neighbor not in visited:
                    coords[neighbor] = (row, c)
                    grid[(row, c)] = neighbor
                    visited.add(neighbor)
                    break

    r1, c1 = coords[1]
    r2, c2 = coords[2]
    r3, c3 = coords[3]

    dr2, dc2 = r2 - r1, c2 - c1
    dr3, dc3 = r3 - r1, c3 - c1

    x1, y1 = 47, 30
    x2, y2 = 29, 59
    x3, y3 = 56, 35

    dx2, dy2 = x2 - x1, y2 - y1
    dx3, dy3 = x3 - x1, y3 - y1

    det = dr2 * dc3 - dr3 * dc2

    ux = (dx2 * dc3 - dx3 * dc2) / det
    vx = (dr2 * dx3 - dr3 * dx2) / det

    uy = (dy2 * dc3 - dy3 * dc2) / det
    vy = (dr2 * dy3 - dr3 * dy2) / det

    target = 2026
    target_r, target_c = coords[target]

    dr = target_r - r1
    dc = target_c - c1

    final_x = round(x1 + dr * ux + dc * vx)
    final_y = round(y1 + dr * uy + dc * vy)

    return final_x, final_y


if __name__ == "__main__":
    data = read_input("example.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
