"""Crea la estructura de carpetas y archivos para un nuevo día de Advent of Code 2026.

Uso:
    python new_day.py 2
"""

from pathlib import Path
import sys

TEMPLATE = '''from pathlib import Path

BASE_DIR = Path(__file__).parent


def read_input(filename: str = "input.txt") -> str:
    return (BASE_DIR / filename).read_text(encoding="utf-8").strip()


def part1(data: str) -> int | str | None:
    lines = data.splitlines()
    # TODO: implementar Parte 1
    return None


def part2(data: str) -> int | str | None:
    lines = data.splitlines()
    # TODO: implementar Parte 2
    return None


if __name__ == "__main__":
    data = read_input("input.txt")
    print(f"Part 1: {part1(data)}")
    print(f"Part 2: {part2(data)}")
'''


def main() -> None:
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        print("Uso: python new_day.py <numero_dia>  (ej. python new_day.py 2)")
        sys.exit(1)

    day = int(sys.argv[1])
    if not 1 <= day <= 25:
        print("El número de día debe estar entre 1 y 25.")
        sys.exit(1)

    day_dir = Path(__file__).parent / f"day{day:02d}"
    day_dir.mkdir(exist_ok=True)

    solution_file = day_dir / "solution.py"
    if not solution_file.exists():
        solution_file.write_text(TEMPLATE, encoding="utf-8")

    for filename in ("input.txt", "example.txt"):
        file_path = day_dir / filename
        if not file_path.exists():
            file_path.write_text("", encoding="utf-8")

    print(f"Listo: {day_dir}")


if __name__ == "__main__":
    main()
