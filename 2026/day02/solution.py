from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> int:
    instructions = list(data.strip())
    tiles = ["r", "o", "y", "g", "b", "v"]

    current_tile = "r"
    total_dist = 0

    for next_tile in instructions:
        current_index = tiles.index(current_tile)
        next_index = tiles.index(next_tile)

        if next_index > current_index:
            dist = next_index - current_index
        else:
            dist = (6 - current_index) + next_index

        current_tile = tiles[next_index]
        total_dist += dist

    return total_dist


def part2(data: str) -> int:
    instructions = list(data.strip())
    tiles = ["r", "o", "y", "g", "b", "v"]

    total_dist = 0
    current_tile = "r"

    while instructions:
        dists: list[tuple[int, str]] = []
        current_index = tiles.index(current_tile)

        for tile in tiles:
            next_index = tiles.index(tile)

            if next_index > current_index:
                dist = next_index - current_index
            else:
                dist = (6 - current_index) + next_index

            dists.append((dist, tile))

        dists.sort(reverse=True)

        for dist, tile in dists:
            if tile in instructions:
                current_tile = tile
                total_dist += dist
                instructions.remove(tile)
                break

    return total_dist


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
