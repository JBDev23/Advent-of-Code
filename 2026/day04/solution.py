from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> int:
    barcodes = data.splitlines()
    count = 0

    for barcode in barcodes:
        chars = list(barcode)
        ins: list[str] = []

        for length in range(1, len(chars) + 1):
            ins = []
            for i in range(length):
                letters: set[str] = set()
                j = i
                while j < len(chars):
                    if chars[j] != "?":
                        letters.add(chars[j])
                    j += length

                if len(letters) > 1:
                    break
                elif len(letters) == 1:
                    ins.append(letters.pop())
                else:
                    ins.append("r")

            if len(ins) == length:
                break

        count += len(ins)

    return count


def part2(data: str) -> int:
    barcode = list("".join(data.split()))
    ins: list[str] = []

    for length in range(1, len(barcode) + 1):
        ins = []
        for i in range(length):
            letters: set[str] = set()
            j = i
            while j < len(barcode):
                if barcode[j] != "?":
                    letters.add(barcode[j])
                j += length

            if len(letters) > 1:
                break
            elif len(letters) == 1:
                ins.append(letters.pop())
            else:
                ins.append("r")

        if len(ins) == length:
            break

    return len(ins)


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
