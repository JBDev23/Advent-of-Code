from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> str:
    lines = data.splitlines()
    seed = list(lines[0].split(": ")[1])
    pw_start = int(lines[1].split(": ")[1])
    pw_len = int(lines[2].split(": ")[1])

    ex_seed = seed
    n = 1
    while len(ex_seed) <= (pw_start + pw_len):
        to_copy = ex_seed[n - 1 : (n - 1) + n]
        to_copy.reverse()
        ex_seed.extend(to_copy)
        n += 1

    password = ex_seed[pw_start - 1 : (pw_start - 1) + pw_len]
    return "".join(password)


def part2(data: str) -> str:
    lines = data.splitlines()
    seed = list(lines[0].split(": ")[1])
    pw_start = int(lines[1].split(": ")[1]) + 100000000000000
    pw_len = int(lines[2].split(": ")[1])

    password: list[str] = []
    for i in range(pw_len):
        idx = (pw_start - 1) + i
        while idx >= len(seed):
            k = idx - len(seed)
            low = 1
            high = k + 1
            while low < high:
                mid = (low + high) // 2
                total = (mid * (mid + 1)) // 2
                if total > k:
                    high = mid
                else:
                    low = mid + 1

            n = low
            j = k - ((n - 1) * n) // 2
            idx = (2 * n - 2) - j

        password.append(seed[idx])

    return "".join(password)


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
