from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def execute_button(current_value: int, button: str) -> int:
    cmd = button[1:-1]

    if cmd == "oct":
        return int(f"{current_value:o}")
    elif cmd == "bksp":
        return current_value // 10
    elif cmd.startswith("*"):
        return current_value * int(cmd[1:])
    elif cmd.startswith("/"):
        return current_value // int(cmd[1:])
    elif "->" in cmd:
        a, b = cmd.split("->")
        new_text = str(current_value).replace(a, b)
        return int(new_text)
    elif cmd.isdigit():
        if current_value == 0:
            return int(cmd)
        return int(f"{current_value}{cmd}")

    return current_value


def part1(data: str) -> int:
    buttons = data.split()
    current_level = {0}

    for _ in range(3):
        next_level: set[int] = set()
        for number in current_level:
            for button in buttons:
                new_value = execute_button(number, button)
                next_level.add(new_value)

        current_level = next_level

    return sum(current_level)


def part2(data: str) -> int:
    buttons = data.split()
    visited = {0}
    frontier = {0}

    while frontier:
        next_frontier: set[int] = set()
        for number in frontier:
            for button in buttons:
                new_value = execute_button(number, button)
                if new_value > 9999:
                    new_value = number

                if new_value not in visited:
                    visited.add(new_value)
                    next_frontier.add(new_value)

        frontier = next_frontier

    return sum(visited)


if __name__ == "__main__":
    data = read_input("example.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
