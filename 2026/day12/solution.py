import heapq
from collections import deque
from pathlib import Path

BASE_DIR = Path(__file__).parent

Gate = tuple[str, int]
State = tuple[int, int, str, int]

directions: set[tuple[int, int]] = {
    (-1, 0),
    (1, 0),
    (0, -1),
    (0, 1),
}

cardinal_directions: dict[str, tuple[int, int]] = {
    "N": (-1, 0),
    "S": (1, 0),
    "W": (0, -1),
    "E": (0, 1),
}

cardinal_opposites: dict[str, str] = {
    "N": "S",
    "S": "N",
    "W": "E",
    "E": "W",
}


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> int:
    rooms: dict[str, tuple[list[list[str]], list[list[str]]]] = {}
    for block in data.strip().split("\n\n\n"):
        header, map1, map2 = block.split("\n\n")
        name = header.split('"')[1]
        rooms[name] = (
            [list(row) for row in map1.splitlines()],
            [list(row) for row in map2.splitlines()],
        )

    room_distances: dict[str, dict[Gate, dict[Gate, int]]] = {}
    for room, maps in rooms.items():
        grid = maps[1]
        rows = len(grid)
        cols = len(grid[0])

        gates: dict[Gate, tuple[int, int]] = {
            ("N", 0): (0, grid[0].index(".")),
            ("S", 0): (rows - 1, grid[-1].index(".")),
            ("E", 0): ([row[-1] for row in grid].index("."), cols - 1),
            ("W", 0): ([row[0] for row in grid].index("."), 0),
        }

        coord_to_gate = {coords: gate for gate, coords in gates.items()}
        distances: dict[Gate, dict[Gate, int]] = {}

        for gate, coords in gates.items():
            distances[gate] = {}
            queue: deque[tuple[int, int, int]] = deque([(coords[0], coords[1], 0)])
            visited: set[tuple[int, int]] = {coords}

            while queue:
                r, c, dist = queue.popleft()
                if (r, c) in coord_to_gate and coord_to_gate[(r, c)] != gate:
                    other_gate = coord_to_gate[(r, c)]
                    distances[gate][other_gate] = dist

                for dr, dc in directions:
                    nr, nc = r + dr, c + dc
                    if (
                        0 <= nr < rows
                        and 0 <= nc < cols
                        and grid[nr][nc] != "#"
                        and (nr, nc) not in visited
                    ):
                        queue.append((nr, nc, dist + 1))
                        visited.add((nr, nc))

        room_distances[room] = distances

    width = 1
    for _ in range(9):
        new_room_distances: dict[str, dict[Gate, dict[Gate, int]]] = {}
        size = 0

        for room, maps in rooms.items():
            r_map = maps[0]
            size = len(r_map[0])
            state_to_outer: dict[State, Gate] = {}

            for c in range(size):
                for gate in room_distances[r_map[0][c]]:
                    if gate[0] == "N":
                        state_to_outer[(0, c, "N", gate[1])] = ("N", c * width + gate[1])
                for gate in room_distances[r_map[size - 1][c]]:
                    if gate[0] == "S":
                        state_to_outer[(size - 1, c, "S", gate[1])] = (
                            "S",
                            c * width + gate[1],
                        )

            for r in range(size):
                for gate in room_distances[r_map[r][0]]:
                    if gate[0] == "W":
                        state_to_outer[(r, 0, "W", gate[1])] = ("W", r * width + gate[1])
                for gate in room_distances[r_map[r][size - 1]]:
                    if gate[0] == "E":
                        state_to_outer[(r, size - 1, "E", gate[1])] = (
                            "E",
                            r * width + gate[1],
                        )

            new_room_distances[room] = {}

            for start_state, start_label in state_to_outer.items():
                heap: list[tuple[int, State]] = [(0, start_state)]
                visited_states: set[State] = set()
                destinations: dict[Gate, int] = {}

                while heap:
                    cost, current_state = heapq.heappop(heap)
                    if current_state in visited_states:
                        continue
                    visited_states.add(current_state)

                    if current_state in state_to_outer and current_state != start_state:
                        destinations[state_to_outer[current_state]] = cost

                    r, c, direction, index = current_state
                    neighbors = room_distances[r_map[r][c]].get((direction, index), {})

                    for (other_dir, other_idx), weight in neighbors.items():
                        next_state = (r, c, other_dir, other_idx)
                        if next_state not in visited_states:
                            heapq.heappush(heap, (cost + weight, next_state))

                    dr, dc = cardinal_directions[direction]
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < size and 0 <= nc < size:
                        neighbor_state = (nr, nc, cardinal_opposites[direction], index)
                        if neighbor_state not in visited_states:
                            heapq.heappush(heap, (cost + 1, neighbor_state))

                if destinations:
                    new_room_distances[room][start_label] = destinations

        room_distances = new_room_distances
        width *= size

    best: int | None = None
    for origin, destinations in room_distances["T"].items():
        if origin[0] == "W":
            for destination, cost in destinations.items():
                if destination[0] == "E":
                    best = cost if best is None else min(best, cost)

    assert best is not None
    return best


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
