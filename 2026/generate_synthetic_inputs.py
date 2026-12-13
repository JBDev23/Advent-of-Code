"""Deterministic generator for synthetic Advent of Code 2026 datasets (Days 01-12).

Creates `2026/dayXX/synthetic.txt` for all 12 days using fixed `random.Random`
seeds so outputs are 100% reproducible, realistic, solvable for both Part 1 and
Part 2, and sized smoothly for the web visualizations.
"""

from __future__ import annotations

import heapq
import random
from collections import deque
from pathlib import Path

BASE_DIR = Path(__file__).parent
MASTER_SEED = 20261212


def rng_for_day(day: int) -> random.Random:
    return random.Random(MASTER_SEED + day * 1009)


# ---------------------------------------------------------------------------
# Day 01 — Dusty Shed (Container ID frequencies)
# ---------------------------------------------------------------------------
def generate_day01(rng: random.Random) -> str:
    # 45 distinct 3-to-4-digit IDs, strictly separated top-3 and bottom-3 counts
    ids = rng.sample(range(111, 9889), 45)
    top3_counts = [97, 85, 74]
    bottom3_counts = [3, 6, 9]
    mid_counts = [rng.randint(15, 58) for _ in range(len(ids) - 6)]
    counts = top3_counts + mid_counts + bottom3_counts

    entries: list[str] = []
    for item_id, freq in zip(ids, counts):
        entries.extend([str(item_id)] * freq)

    rng.shuffle(entries)
    return "\n".join(entries)


# ---------------------------------------------------------------------------
# Day 02 — Fulminating Farmland (roygbv tile sequence)
# ---------------------------------------------------------------------------
def generate_day02(rng: random.Random) -> str:
    # Uneven color distribution so greedy Part 2 shifts jump lengths organically
    color_counts = {
        "r": 188,
        "o": 134,
        "y": 212,
        "g": 116,
        "b": 194,
        "v": 156,
    }
    chars: list[str] = []
    for color, count in color_counts.items():
        chars.extend([color] * count)
    rng.shuffle(chars)
    return "".join(chars)


# ---------------------------------------------------------------------------
# Day 03 — Foggy Forest (2D tree grid with aligned & rotated squares)
# ---------------------------------------------------------------------------
def generate_day03(rng: random.Random) -> str:
    size = 81
    grid = [["." for _ in range(size)] for _ in range(size)]

    # Background trees (~13% density -> ~850 background trees)
    for y in range(size):
        for x in range(size):
            if rng.random() < 0.13:
                grid[y][x] = "#"

    # Plant explicit aligned squares across small, medium, and large tiers
    tiers = [(2, 14, 14), (15, 36, 10), (37, 62, 6)]
    for lo, hi, count in tiers:
        for _ in range(count):
            d = rng.randint(lo, hi)
            x = rng.randint(0, size - 1 - d)
            y = rng.randint(0, size - 1 - d)
            for px, py in ((x, y), (x + d, y), (x, y + d), (x + d, y + d)):
                grid[py][px] = "#"

    # Plant explicit rotated squares (dx > 0, dy > 0)
    planted_rot = 0
    attempts = 0
    while planted_rot < 40 and attempts < 500:
        attempts += 1
        dx = rng.randint(2, 24)
        dy = rng.randint(1, 24)
        x1 = rng.randint(dy, size - 1 - dx)
        y1 = rng.randint(0, size - 1 - dx - dy)
        verts = [
            (x1, y1),
            (x1 + dx, y1 + dy),
            (x1 - dy, y1 + dx),
            (x1 + dx - dy, y1 + dy + dx),
        ]
        if all(0 <= vx < size and 0 <= vy < size for vx, vy in verts):
            for vx, vy in verts:
                grid[vy][vx] = "#"
            planted_rot += 1

    return "\n".join("".join(row) for row in grid)


# ---------------------------------------------------------------------------
# Day 04 — Perilous Pier (Periodic barcodes with '?' wildcards)
# ---------------------------------------------------------------------------
def generate_day04(rng: random.Random) -> str:
    colors = ["r", "o", "y", "g", "b", "v"]
    giant_period = 421  # prime -> avoids accidental sub-periods
    total_chars = 6000

    # Base periodic pattern of length 421
    base_pattern = [rng.choice(colors) for _ in range(giant_period)]
    # Leave 3 residue classes completely wildcard ('?') so default-fill logic is exercised
    wildcard_classes = set(rng.sample(range(giant_period), 3))

    # Build the full 6000-char stream with ~66% wildcards
    stream: list[str] = []
    for pos in range(total_chars):
        cls = pos % giant_period
        if cls in wildcard_classes or rng.random() < 0.66:
            stream.append("?")
        else:
            stream.append(base_pattern[cls])

    # Split into variable-length lines (7..23 chars) so Part 1 yields diverse periods
    lines: list[str] = []
    idx = 0
    while idx < total_chars:
        remaining = total_chars - idx
        if remaining <= 23:
            line_len = remaining
        else:
            line_len = rng.randint(7, 23)
            if total_chars - (idx + line_len) < 7:
                line_len = remaining
        lines.append("".join(stream[idx : idx + line_len]))
        idx += line_len

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Day 05 — Rhythmic Factory (Microwave buttons)
# ---------------------------------------------------------------------------
def generate_day05(rng: random.Random) -> str:
    # 9 unique buttons covering all 6 operation kinds; yields rich 0..9999 BFS
    # with overflows and a non-empty unreachable set.
    buttons = [
        "[bksp]",
        "[7]",
        "[oct]",
        "[*4]",
        "[3]",
        "[/3]",
        "[*5]",
        "[2->8]",
        "[0->6]",
    ]
    # Deterministic shuffle of button layout
    shuffled = buttons[:]
    rng.shuffle(shuffled)
    return " ".join(shuffled)


# ---------------------------------------------------------------------------
# Day 06 — Obscured Airfield (41x41 tangled grid graph with 3 rigid anchors)
# ---------------------------------------------------------------------------
def generate_day06(rng: random.Random) -> str:
    size = 41
    # Anchors expected by both solution.py and Day06Part2Viz.tsx:
    #   ID 1 -> (47, 30), ID 2 -> (29, 59), ID 3 -> (56, 35), target -> 2026
    # Use rigid transform X = 62 - r, Y = 25 + c:
    #   ID 1 -> (r=15, c=5), ID 2 -> (r=33, c=34), ID 3 -> (r=6, c=10)
    fixed_positions: dict[tuple[int, int], int] = {
        (15, 5): 1,
        (33, 34): 2,
        (6, 10): 3,
        (27, 22): 2026,
    }

    total_cells = size * size
    reserved = set(fixed_positions.values())
    pool = [n for n in range(4, 3600) if n not in reserved]
    other_ids = rng.sample(pool, total_cells - len(fixed_positions))

    grid_ids: list[list[int]] = [[0] * size for _ in range(size)]
    it = iter(other_ids)
    for r in range(size):
        for c in range(size):
            if (r, c) in fixed_positions:
                grid_ids[r][c] = fixed_positions[(r, c)]
            else:
                grid_ids[r][c] = next(it)

    # Emit each undirected grid edge once, randomly oriented src -> dst
    adj: dict[int, list[int]] = {}
    for r in range(size):
        for c in range(size):
            u = grid_ids[r][c]
            for dr, dc in ((0, 1), (1, 0)):
                nr, nc = r + dr, c + dc
                if nr < size and nc < size:
                    v = grid_ids[nr][nc]
                    if rng.random() < 0.5:
                        adj.setdefault(u, []).append(v)
                    else:
                        adj.setdefault(v, []).append(u)

    lines: list[str] = []
    for origin, dests in adj.items():
        rng.shuffle(dests)
        lines.append(f"{origin}-{','.join(str(d) for d in dests)}")
    rng.shuffle(lines)
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Day 07 — Lava Flows (2D coordinate DAG for SHOVEL + linear system for X)
# ---------------------------------------------------------------------------
def _fmt_offset(dx: int, dy: int) -> str:
    sx = f"+{dx}" if dx >= 0 else str(dx)
    sy = f"+{dy}" if dy >= 0 else str(dy)
    return f"{sx},{sy}"


def generate_day07(rng: random.Random) -> str:
    # Pool of clean uppercase 3-letter names (avoiding SHOVEL and X)
    alphabet = "ABCDEFGHJKLMNPQRSTUVWYZ"
    name_pool: list[str] = []
    for a in alphabet:
        for b in alphabet:
            for c in alphabet:
                name_pool.append(f"{a}{b}{c}")
    rng.shuffle(name_pool)
    name_iter = iter(name_pool)

    rules: list[str] = []

    # 1) SHOVEL DAG (Part 1): ~38 nodes, all coordinates even so midpoints are exact
    # Build bottom-up layers so there are zero cycles and light sharing (cache hits)
    shovel_coords: dict[str, tuple[int, int]] = {}
    layer_nodes: list[list[str]] = []

    # Layer 0: 10 anchor ("at") nodes
    l0: list[str] = []
    for _ in range(10):
        name = next(name_iter)
        x = rng.randint(4000, 12000) * 2
        y = rng.randint(4000, 12000) * 2
        shovel_coords[name] = (x, y)
        rules.append(f"{name} is at {x},{y}")
        l0.append(name)
    layer_nodes.append(l0)

    # Layers 1..4: mix of offset and midpoint rules with even coordinates
    for layer_size in (10, 8, 6, 4):
        prev_all = [n for layer in layer_nodes for n in layer]
        prev_top = layer_nodes[-1]
        cur_layer: list[str] = []
        for idx in range(layer_size):
            name = next(name_iter)
            if idx % 2 == 0 and len(prev_top) >= 2:
                # Pick two distinct references with matching parity (all even here -> exact midpoint)
                ref1 = prev_top[idx % len(prev_top)]
                ref2 = rng.choice([n for n in prev_all if n != ref1])
                x1, y1 = shovel_coords[ref1]
                x2, y2 = shovel_coords[ref2]
                # Ensure midpoint is even by adding offset wrapper if needed
                mx, my = (x1 + x2) // 2, (y1 + y2) // 2
                if mx % 2 != 0 or my % 2 != 0:
                    # Use offset instead so all coordinates stay even
                    dx = rng.randint(-450, 450) * 2
                    dy = rng.randint(-450, 450) * 2
                    shovel_coords[name] = (x1 + dx, y1 + dy)
                    rules.append(f"{name} is {_fmt_offset(dx, dy)} from {ref1}")
                else:
                    shovel_coords[name] = (mx, my)
                    rules.append(f"{name} is between {ref1} and {ref2}")
            else:
                ref = prev_top[idx % len(prev_top)]
                rx, ry = shovel_coords[ref]
                dx = rng.randint(-400, 400) * 2
                dy = rng.randint(-400, 400) * 2
                shovel_coords[name] = (rx + dx, ry + dy)
                rules.append(f"{name} is {_fmt_offset(dx, dy)} from {ref}")
            cur_layer.append(name)
        layer_nodes.append(cur_layer)

    # Final SHOVEL rule: between two nodes in top layer (with matching parity)
    top = layer_nodes[-1]
    s_ref1, s_ref2 = top[0], top[1]
    sx1, sy1 = shovel_coords[s_ref1]
    sx2, sy2 = shovel_coords[s_ref2]
    assert (sx1 + sx2) % 2 == 0 and (sy1 + sy2) % 2 == 0
    rules.append(f"SHOVEL is between {s_ref1} and {s_ref2}")

    # 2) Algebraic component for X (Part 2):
    # Ground-truth integer coordinates for X and 24 linked variables.
    # Equations form a sparse invertible system where X appears ONLY on RHS
    # and resolves uniquely to exact integer coordinates with small denominators.
    x_true = (11482, 14628)
    x_vars = [next(name_iter) for _ in range(24)]
    x_coords: dict[str, tuple[int, int]] = {"X": x_true}

    # Build a forward chain from X for first 12 vars (offsets & midpoints)
    # and anchor endpoints cleanly so the linear system has rank == len(vars)+1.
    # Structure:
    #   - Anchor A0, A1, A2 have known `at` rules.
    #   - Chain 1: v0 is between X and A0 (so 2*v0 - X - A0 = 0)
    #              v1 is offset from v0, ..., v5 is offset from v4
    #              v5 is ALSO given an `at` rule (closing the system for X!)
    #   - Chain 2 (coupled): v6 is between v2 and A1, v7 is offset from v6, ...
    #   - Extra midpoints referencing X and chain nodes to create rich RREF pivoting.
    a0, a1, a2 = x_vars[0], x_vars[1], x_vars[2]
    x_coords[a0] = (10240, 13410)
    x_coords[a1] = (12860, 15220)
    x_coords[a2] = (9640, 16180)

    x_rules: list[str] = []
    # Anchor A0, A1, A2
    for anchor in (a0, a1, a2):
        ax, ay = x_coords[anchor]
        x_rules.append(f"{anchor} is at {ax},{ay}")

    # v3 = midpoint(X, a0) -> X + a0 = 2*v3 (both even so exact!)
    v3 = x_vars[3]
    x_coords[v3] = ((x_true[0] + x_coords[a0][0]) // 2, (x_true[1] + x_coords[a0][1]) // 2)
    x_rules.append(f"{v3} is between X and {a0}")

    # Chain v4..v9 via offsets from v3
    prev = v3
    for v in x_vars[4:10]:
        dx = rng.randint(-350, 350) * 2
        dy = rng.randint(-350, 350) * 2
        px, py = x_coords[prev]
        x_coords[v] = (px + dx, py + dy)
        x_rules.append(f"{v} is {_fmt_offset(dx, dy)} from {prev}")
        prev = v

    # Second branch from X: v10 is offset from X, v11..v14 chain via offsets & midpoints
    v10 = x_vars[10]
    dx10, dy10 = rng.randint(-300, 300) * 2, rng.randint(-300, 300) * 2
    x_coords[v10] = (x_true[0] + dx10, x_true[1] + dy10)
    x_rules.append(f"{v10} is {_fmt_offset(dx10, dy10)} from X")

    # v11 is between v10 and a1 (ensure parity matches)
    if (x_coords[v10][0] + x_coords[a1][0]) % 2 != 0:
        x_coords[a1] = (x_coords[a1][0] + 1, x_coords[a1][1])
    if (x_coords[v10][1] + x_coords[a1][1]) % 2 != 0:
        x_coords[a1] = (x_coords[a1][0], x_coords[a1][1] + 1)
    v11 = x_vars[11]
    x_coords[v11] = (
        (x_coords[v10][0] + x_coords[a1][0]) // 2,
        (x_coords[v10][1] + x_coords[a1][1]) // 2,
    )
    x_rules.append(f"{v11} is between {v10} and {a1}")

    prev = v11
    for v in x_vars[12:18]:
        dx = rng.randint(-320, 320) * 2
        dy = rng.randint(-320, 320) * 2
        px, py = x_coords[prev]
        x_coords[v] = (px + dx, py + dy)
        x_rules.append(f"{v} is {_fmt_offset(dx, dy)} from {prev}")
        prev = v

    # Couple both branches through v18 = midpoint(v9, v17)
    # First adjust a2 or use offset to make parity match if needed
    v9, v17 = x_vars[9], x_vars[17]
    if (x_coords[v9][0] + x_coords[v17][0]) % 2 != 0 or (
        x_coords[v9][1] + x_coords[v17][1]
    ) % 2 != 0:
        # Add 1-unit parity fix offset on a bridge node v18
        v18 = x_vars[18]
        x_coords[v18] = (x_coords[v17][0] + 1, x_coords[v17][1] + 1)
        dx = (x_coords[v9][0] - x_coords[v17][0]) % 2
        dy = (x_coords[v9][1] - x_coords[v17][1]) % 2
        x_coords[v18] = (x_coords[v17][0] + dx, x_coords[v17][1] + dy)
        x_rules.append(f"{v18} is {_fmt_offset(dx, dy)} from {v17}")
        bridge = v18
    else:
        v18 = x_vars[18]
        dx, dy = 120, -84
        x_coords[v18] = (x_coords[v17][0] + dx, x_coords[v17][1] + dy)
        x_rules.append(f"{v18} is {_fmt_offset(dx, dy)} from {v17}")
        bridge = v18

    v19 = x_vars[19]
    x_coords[v19] = (
        (x_coords[v9][0] + x_coords[bridge][0]) // 2,
        (x_coords[v9][1] + x_coords[bridge][1]) // 2,
    )
    x_rules.append(f"{v19} is between {v9} and {bridge}")

    # Continue chain v20..v23 from v19
    prev = v19
    for v in x_vars[20:24]:
        dx = rng.randint(-280, 280) * 2
        dy = rng.randint(-280, 280) * 2
        px, py = x_coords[prev]
        x_coords[v] = (px + dx, py + dy)
        x_rules.append(f"{v} is {_fmt_offset(dx, dy)} from {prev}")
        prev = v

    # Pinning equation: v23 is at its exact coordinate (placed near the end of the file
    # so Part 2 visualization builds the algebraic system before cascading to X!)
    pin_rule = f"{x_vars[23]} is at {x_coords[x_vars[23]][0]},{x_coords[x_vars[23]][1]}"

    # 3) Disconnected noise components (~215 rules) for rich map + RREF table
    noise_rules: list[str] = []
    for _ in range(18):
        comp_len = rng.randint(8, 15)
        comp_names = [next(name_iter) for _ in range(comp_len)]
        comp_coords: dict[str, tuple[int, int]] = {}
        # 2 anchors per noise cluster
        for i in range(2):
            nx = rng.randint(4000, 12000) * 2
            ny = rng.randint(4000, 12000) * 2
            comp_coords[comp_names[i]] = (nx, ny)
            noise_rules.append(f"{comp_names[i]} is at {nx},{ny}")
        for i in range(2, comp_len):
            nm = comp_names[i]
            if rng.random() < 0.35 and i >= 2:
                r1, r2 = rng.sample(comp_names[:i], 2)
                x1, y1 = comp_coords[r1]
                x2, y2 = comp_coords[r2]
                if (x1 + x2) % 2 == 0 and (y1 + y2) % 2 == 0:
                    comp_coords[nm] = ((x1 + x2) // 2, (y1 + y2) // 2)
                    noise_rules.append(f"{nm} is between {r1} and {r2}")
                    continue
            ref = rng.choice(comp_names[:i])
            rx, ry = comp_coords[ref]
            dx = rng.randint(-400, 400) * 2
            dy = rng.randint(-400, 400) * 2
            comp_coords[nm] = (rx + dx, ry + dy)
            noise_rules.append(f"{nm} is {_fmt_offset(dx, dy)} from {ref}")

    all_rules = rules + x_rules + noise_rules
    rng.shuffle(all_rules)
    # Insert pin_rule around 82% of the file so the Gauss-Jordan cascade happens dramatically
    insert_pos = int(len(all_rules) * 0.82)
    all_rules.insert(insert_pos, pin_rule)
    return "\n".join(all_rules)


# ---------------------------------------------------------------------------
# Day 08 — Word Pass (Seed expansion + 10^14 backward index mapping)
# ---------------------------------------------------------------------------
def generate_day08(rng: random.Random) -> str:
    # Choose 8 distinct letters from the curated Day08Viz color palette
    palette_letters = list("abdefhjmncrs")
    seed = "".join(rng.sample(palette_letters, 8))
    pw_start = 1842
    pw_len = 14
    return f"Seed: {seed}\nPassword start: {pw_start}\nPassword length: {pw_len}"


# ---------------------------------------------------------------------------
# Day 09 — Peaceful Parlor (32x32 PCB single Hamiltonian circuit)
# ---------------------------------------------------------------------------
_D9_DIRS = {"U": (-1, 0), "D": (1, 0), "L": (0, -1), "R": (0, 1)}
_D9_TILES = {
    "|": frozenset({"U", "D"}),
    "-": frozenset({"L", "R"}),
    "F": frozenset({"D", "R"}),
    "7": frozenset({"D", "L"}),
    "L": frozenset({"U", "R"}),
    "J": frozenset({"U", "L"}),
}
_D9_DIRS_TO_TILE = {v: k for k, v in _D9_TILES.items()}
_D9_OPP = {"U": "D", "D": "U", "L": "R", "R": "L"}


def _d9_eval(grid: list[list[str]], i: int, j: int) -> tuple[set[str], set[str]]:
    rows, cols = len(grid), len(grid[0])
    forbidden: set[str] = set()
    required: set[str] = set()
    for d, (dr, dc) in _D9_DIRS.items():
        ni, nj = i + dr, j + dc
        if 0 <= ni < rows and 0 <= nj < cols:
            nb = grid[ni][nj]
            if nb in _D9_TILES:
                if _D9_OPP[d] in _D9_TILES[nb]:
                    required.add(d)
                else:
                    forbidden.add(d)
            elif nb == "#":
                forbidden.add(d)
        else:
            forbidden.add(d)
    possible = {
        t
        for t, ds in _D9_TILES.items()
        if required.issubset(ds) and forbidden.isdisjoint(ds)
    }
    return possible, required


def _d9_simplify_stats(grid_in: list[list[str]]) -> tuple[int, int, int]:
    grid = [r[:] for r in grid_in]
    passes = 0
    deduced = 0
    while True:
        changed = False
        for i, row in enumerate(grid):
            for j, val in enumerate(row):
                if val == ".":
                    possible, _ = _d9_eval(grid, i, j)
                    if len(possible) == 1:
                        grid[i][j] = possible.pop()
                        deduced += 1
                        changed = True
        if not changed:
            break
        passes += 1
    remaining = sum(1 for r in grid for v in r if v == ".")
    return passes, deduced, remaining


def _d9_solve_with_limit(
    grid_in: list[list[str]], max_nodes: int = 300
) -> tuple[bool, int, list[list[str]] | None]:
    """Run exact Day 09 Part 2 solver with a node cap to verify fast solvability."""
    rows, cols = len(grid_in), len(grid_in[0])
    total_valid = sum(1 for r in grid_in for v in r if v != "#")
    stack = [[r[:] for r in grid_in]]
    nodes = 0

    while stack:
        current = stack.pop()
        nodes += 1
        if nodes > max_nodes:
            return False, nodes, None

        # Propagate forced cells
        queue = [
            (i, j)
            for i, row in enumerate(current)
            for j, v in enumerate(row)
            if v == "."
        ]
        err = False
        while queue:
            i, j = queue.pop()
            if current[i][j] == ".":
                possible, _ = _d9_eval(current, i, j)
                if not possible:
                    err = True
                    break
                if len(possible) == 1:
                    current[i][j] = possible.pop()
                    for dr, dc in _D9_DIRS.values():
                        ni, nj = i + dr, j + dc
                        if 0 <= ni < rows and 0 <= nj < cols and current[ni][nj] == ".":
                            queue.append((ni, nj))
        if err:
            continue

        best_cell: tuple[int, int] | None = None
        best_opts: set[str] | None = None
        best_score: tuple[int, int] | None = None
        for i, row in enumerate(current):
            for j, v in enumerate(row):
                if v == ".":
                    possible, req = _d9_eval(current, i, j)
                    if not possible:
                        err = True
                        break
                    sc = (len(possible), -len(req))
                    if best_score is None or sc < best_score:
                        best_score = sc
                        best_cell = (i, j)
                        best_opts = possible
            if err:
                break
        if err:
            continue

        if best_cell is None:
            # Verify single closed circuit
            start = next(
                (i, j)
                for i, r in enumerate(current)
                for j, v in enumerate(r)
                if v != "#"
            )
            exit_d = next(iter(_D9_TILES[current[start[0]][start[1]]]))
            dr, dc = _D9_DIRS[exit_d]
            cur = (start[0] + dr, start[1] + dc)
            entry = _D9_OPP[exit_d]
            cnt = 1
            while True:
                cnt += 1
                (exit_d,) = _D9_TILES[current[cur[0]][cur[1]]] - {entry}
                dr, dc = _D9_DIRS[exit_d]
                cur = (cur[0] + dr, cur[1] + dc)
                entry = _D9_OPP[exit_d]
                if cur == start and cnt > 1:
                    if cnt == total_valid:
                        return True, nodes, current
                    break
            continue

        # Premature closed loop prune
        visited: set[tuple[int, int]] = set()
        for i, row in enumerate(current):
            for j, v in enumerate(row):
                if v in _D9_TILES and (i, j) not in visited:
                    pend = [(i, j)]
                    visited.add((i, j))
                    is_open = False
                    while pend:
                        ci, cj = pend.pop()
                        for d in _D9_TILES[current[ci][cj]]:
                            dr, dc = _D9_DIRS[d]
                            ni, nj = ci + dr, cj + dc
                            nb = current[ni][nj]
                            if nb == ".":
                                is_open = True
                            elif nb in _D9_TILES and (ni, nj) not in visited:
                                visited.add((ni, nj))
                                pend.append((ni, nj))
                    if not is_open:
                        err = True
                        break
            if err:
                break
        if err:
            continue

        # Parity of doors into '.' regions
        vis_dots: set[tuple[int, int]] = set()
        for i, row in enumerate(current):
            for j, v in enumerate(row):
                if v == "." and (i, j) not in vis_dots:
                    pend = [(i, j)]
                    vis_dots.add((i, j))
                    ports = 0
                    while pend:
                        ci, cj = pend.pop()
                        for d, (dr, dc) in _D9_DIRS.items():
                            ni, nj = ci + dr, cj + dc
                            if 0 <= ni < rows and 0 <= nj < cols:
                                nb = current[ni][nj]
                                if nb == "." and (ni, nj) not in vis_dots:
                                    vis_dots.add((ni, nj))
                                    pend.append((ni, nj))
                                elif nb in _D9_TILES and _D9_OPP[d] in _D9_TILES[nb]:
                                    ports += 1
                    if ports == 0 or ports % 2 != 0:
                        err = True
                        break
            if err:
                break
        if err:
            continue

        # Global connectivity
        start = next(
            (i, j)
            for i, r in enumerate(current)
            for j, v in enumerate(r)
            if v != "#"
        )
        reached = {start}
        pend = [start]
        while pend:
            ci, cj = pend.pop()
            ct = current[ci][cj]
            ds = _D9_TILES[ct] if ct in _D9_TILES else _D9_DIRS
            for d in ds:
                dr, dc = _D9_DIRS[d]
                ni, nj = ci + dr, cj + dc
                if 0 <= ni < rows and 0 <= nj < cols and (ni, nj) not in reached:
                    nb = current[ni][nj]
                    if nb == "." or (nb in _D9_TILES and _D9_OPP[d] in _D9_TILES[nb]):
                        reached.add((ni, nj))
                        pend.append((ni, nj))
        if len(reached) < total_valid:
            continue

        assert best_opts is not None
        for opt in sorted(best_opts):
            nxt = [r[:] for r in current]
            nxt[best_cell[0]][best_cell[1]] = opt
            stack.append(nxt)

    return False, nodes, None


def generate_day09(rng: random.Random) -> str:
    # Build a 32x32 single Hamiltonian cycle by expanding a randomized spanning tree
    # on a connected subset of a 16x16 coarse grid (2x2 fine block per coarse cell).
    coarse_n = 16
    fine_n = coarse_n * 2

    # Start from the full 16x16 coarse grid and carve out ~18 scattered '#' 2x2
    # mounting-hole blocks while keeping the remaining coarse cells connected,
    # so the PCB fills the entire 32x32 frame cleanly.
    active: set[tuple[int, int]] = {
        (r, c) for r in range(coarse_n) for c in range(coarse_n)
    }
    interior_candidates = [
        (r, c)
        for r in range(1, coarse_n - 1)
        for c in range(1, coarse_n - 1)
    ]
    rng.shuffle(interior_candidates)

    def _is_connected(cells: set[tuple[int, int]]) -> bool:
        start = next(iter(cells))
        seen = {start}
        stack_c = [start]
        while stack_c:
            cr, cc = stack_c.pop()
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nb = (cr + dr, cc + dc)
                if nb in cells and nb not in seen:
                    seen.add(nb)
                    stack_c.append(nb)
        return len(seen) == len(cells)

    removed = 0
    for cand in interior_candidates:
        if removed >= 18:
            break
        # Keep holes slightly spaced out for a cleaner PCB look
        if any(
            abs(cand[0] - hr) + abs(cand[1] - hc) <= 1
            for hr in range(coarse_n)
            for hc in range(coarse_n)
            if (hr, hc) not in active
        ):
            continue
        active.remove(cand)
        if _is_connected(active):
            removed += 1
        else:
            active.add(cand)

    # Build a randomized spanning tree over `active` using randomized DFS
    root = sorted(active)[0]
    tree_edges: set[tuple[tuple[int, int], tuple[int, int]]] = set()
    visited = {root}
    stack = [root]
    while stack:
        cur = stack[-1]
        r, c = cur
        nbs = [
            (r + dr, c + dc)
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1))
            if (r + dr, c + dc) in active and (r + dr, c + dc) not in visited
        ]
        if nbs:
            nxt = rng.choice(nbs)
            visited.add(nxt)
            tree_edges.add((cur, nxt))
            tree_edges.add((nxt, cur))
            stack.append(nxt)
        else:
            stack.pop()

    # Expand spanning tree into a guaranteed single Hamiltonian cycle on fine_n x fine_n.
    # Each active coarse cell (R, C) expands to fine cells (2R,2C), (2R,2C+1), (2R+1,2C), (2R+1,2C+1).
    # Connect two fine cells inside the same coarse cell unless separated by a tree edge,
    # and connect across a coarse boundary iff that boundary IS a tree edge.
    fine_adj: dict[tuple[int, int], set[str]] = {}
    for R, C in sorted(active):
        has_u = ((R, C), (R - 1, C)) in tree_edges
        has_d = ((R, C), (R + 1, C)) in tree_edges
        has_l = ((R, C), (R, C - 1)) in tree_edges
        has_r = ((R, C), (R, C + 1)) in tree_edges

        tl = (2 * R, 2 * C)
        tr = (2 * R, 2 * C + 1)
        bl = (2 * R + 1, 2 * C)
        br = (2 * R + 1, 2 * C + 1)

        for cell in (tl, tr, bl, br):
            fine_adj[cell] = set()

        # Top edge (tl -- tr): present unless tree goes UP from (R, C)
        if has_u:
            fine_adj[tl].add("U")
            fine_adj[tr].add("U")
        else:
            fine_adj[tl].add("R")
            fine_adj[tr].add("L")

        # Bottom edge (bl -- br): present unless tree goes DOWN
        if has_d:
            fine_adj[bl].add("D")
            fine_adj[br].add("D")
        else:
            fine_adj[bl].add("R")
            fine_adj[br].add("L")

        # Left edge (tl -- bl): present unless tree goes LEFT
        if has_l:
            fine_adj[tl].add("L")
            fine_adj[bl].add("L")
        else:
            fine_adj[tl].add("D")
            fine_adj[bl].add("U")

        # Right edge (tr -- br): present unless tree goes RIGHT
        if has_r:
            fine_adj[tr].add("R")
            fine_adj[br].add("R")
        else:
            fine_adj[tr].add("D")
            fine_adj[br].add("U")

    solved_grid: list[list[str]] = [["#" for _ in range(fine_n)] for _ in range(fine_n)]
    valid_cells: list[tuple[int, int]] = []
    for (r, c), ds in fine_adj.items():
        solved_grid[r][c] = _D9_DIRS_TO_TILE[frozenset(ds)]
        valid_cells.append((r, c))

    # Mask cells to '.' while keeping Part 1 visually rich (>=7 passes, >=340 deduced,
    # majority of circuit reconstructed) and Part 2 fast and non-trivial (12 <= DFS nodes <= 240).
    for attempt in range(120):
        mask_prob = 0.62 - (attempt % 16) * 0.005
        puzzle = [row[:] for row in solved_grid]
        for r, c in valid_cells:
            if rng.random() < mask_prob:
                puzzle[r][c] = "."

        passes, deduced, remaining = _d9_simplify_stats(puzzle)
        if passes < 7 or deduced < 340 or remaining < 50 or remaining > 260:
            continue

        ok, nodes, _ = _d9_solve_with_limit(puzzle, max_nodes=240)
        if ok and 12 <= nodes <= 240:
            return "\n".join("".join(row) for row in puzzle)

    raise RuntimeError("Failed to generate a Day 09 board within DFS node budget")


# ---------------------------------------------------------------------------
# Day 10 — Icy Expanse (5 multi-chamber robot maze regions)
# ---------------------------------------------------------------------------
def _build_chamber(rng: random.Random, inner_h: int, inner_w: int) -> list[list[str]]:
    """Create a small connected chamber of size inner_h x inner_w with walls, @ and S."""
    grid = [["#" for _ in range(inner_w)] for _ in range(inner_h)]
    # Carve a spanning tree on odd-parity coordinates (0, 2, 4, ...)
    start = (0, 0)
    grid[0][0] = "."
    stack = [start]
    visited = {start}
    while stack:
        r, c = stack[-1]
        nbs = []
        for dr, dc in ((-2, 0), (2, 0), (0, -2), (0, 2)):
            nr, nc = r + dr, c + dc
            if 0 <= nr < inner_h and 0 <= nc < inner_w and (nr, nc) not in visited:
                nbs.append((nr, nc, r + dr // 2, c + dc // 2))
        if nbs:
            nr, nc, mr, mc = rng.choice(nbs)
            grid[mr][mc] = "."
            grid[nr][nc] = "."
            visited.add((nr, nc))
            stack.append((nr, nc))
        else:
            stack.pop()

    # Open 1-2 extra interior walls for loops/richer broadcast synchronization
    wall_cells = [
        (r, c)
        for r in range(inner_h)
        for c in range(inner_w)
        if grid[r][c] == "#"
    ]
    rng.shuffle(wall_cells)
    opened = 0
    for r, c in wall_cells:
        if opened >= 2:
            break
        open_nbs = sum(
            1
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1))
            if 0 <= r + dr < inner_h and 0 <= c + dc < inner_w and grid[r + dr][c + dc] == "."
        )
        if open_nbs >= 2:
            grid[r][c] = "."
            opened += 1

    # Place @ at top-left (0, 0) and S at bottom-right open cell
    grid[0][0] = "@"
    open_bottom = [
        (r, c)
        for r in range(inner_h - 1, -1, -1)
        for c in range(inner_w - 1, -1, -1)
        if grid[r][c] == "." and (r + c) >= (inner_h + inner_w) // 2
    ]
    sr, sc = open_bottom[0]
    grid[sr][sc] = "S"
    return grid


def _d10_verify_region(
    grid: list[list[str]], max_pops: int = 3500
) -> tuple[bool, int, int, int]:
    """Run Part 1 + Part 2 A* on a region with a pop cap."""
    rows, cols = len(grid), len(grid[0])
    dirs = ((-1, 0), (1, 0), (0, -1), (0, 1))
    robots: list[tuple[int, int]] = []
    shelters: deque[tuple[int, int, int]] = deque()
    dist_s: dict[tuple[int, int], int] = {}

    for r in range(rows):
        for c in range(cols):
            if grid[r][c] == "@":
                robots.append((r, c))
            elif grid[r][c] == "S":
                shelters.append((r, c, 0))
                dist_s[(r, c)] = 0

    while shelters:
        r, c, d = shelters.popleft()
        for dr, dc in dirs:
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#" and (nr, nc) not in dist_s:
                dist_s[(nr, nc)] = d + 1
                shelters.append((nr, nc, d + 1))

    if any(pos not in dist_s for pos in robots):
        return False, 0, 0, 0

    p1_dist = sum(dist_s[pos] for pos in robots)
    max_single = max(dist_s[pos] for pos in robots)

    init_state = tuple(robots)
    init_h = max_single
    heap: list[tuple[int, int, int, tuple[tuple[int, int], ...]]] = [
        (init_h, init_h, 0, init_state)
    ]
    visited: set[tuple[tuple[int, int], ...]] = set()
    pops = 0

    while heap:
        _, h, g, state = heapq.heappop(heap)
        if state in visited:
            continue
        visited.add(state)
        pops += 1
        if pops > max_pops:
            return False, p1_dist, 0, pops
        if h == 0:
            return True, p1_dist, g, pops

        for dr, dc in dirs:
            nxt_list: list[tuple[int, int]] = []
            for r, c in state:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#":
                    nxt_list.append((nr, nc))
                else:
                    nxt_list.append((r, c))
            nxt_state = tuple(nxt_list)
            if nxt_state not in visited:
                nh = max(dist_s[pos] for pos in nxt_state)
                heapq.heappush(heap, (g + 1 + nh, nh, g + 1, nxt_state))

    return False, p1_dist, 0, pops


def generate_day10(rng: random.Random) -> str:
    # 5 regions of increasing complexity, each composed of walled sub-chambers
    specs = [
        (3, 5, 5),  # 3 robots, 7x19
        (3, 5, 7),  # 3 robots, 7x25
        (4, 5, 5),  # 4 robots, 7x25
        (4, 7, 5),  # 4 robots, 9x25
        (4, 7, 7),  # 4 robots, 9x33
    ]
    regions: list[str] = []

    for num_chambers, inner_h, inner_w in specs:
        built: list[list[str]] | None = None
        for _ in range(80):
            chambers = [_build_chamber(rng, inner_h, inner_w) for _ in range(num_chambers)]
            total_w = num_chambers * (inner_w + 1) + 1
            grid = [["#" for _ in range(total_w)]]
            for r in range(inner_h):
                row = ["#"]
                for ch in chambers:
                    row.extend(ch[r])
                    row.append("#")
                grid.append(row)
            grid.append(["#" for _ in range(total_w)])

            ok, p1_d, p2_d, pops = _d10_verify_region(grid, max_pops=3500)
            if ok and p1_d > 0 and p2_d > 0 and pops >= 15:
                built = grid
                break
        if built is None:
            raise RuntimeError(f"Could not build solvable Day 10 region for spec {specs}")
        regions.append("\n".join("".join(row) for row in built))

    return "\n\n".join(regions)


# ---------------------------------------------------------------------------
# Day 11 — Sprawling Warehouse (Conditional accumulator assembly)
# ---------------------------------------------------------------------------
def _d11_merge(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not intervals:
        return []
    intervals.sort()
    merged = [intervals[0]]
    for s, e in intervals[1:]:
        ls, le = merged[-1]
        if s <= le + 1:
            merged[-1] = (ls, max(le, e))
        else:
            merged.append((s, e))
    return merged


def _d11_reverse_step(
    intervals: list[tuple[int, int]], line: str
) -> list[tuple[int, int]]:
    ins = line.split("=")[1].split()

    def rev_base(s: int, e: int, base: list[str]) -> list[tuple[int, int]]:
        if base[1] == "+":
            k = int(base[2])
            return [(s - k, e - k)]
        k = int(base[0])
        return [(k - e, k - s)]

    out: list[tuple[int, int]] = []
    for s, e in intervals:
        if len(ins) == 3:
            out.extend(rev_base(s, e, ins))
        else:
            cond = ins[4:]
            thresh = int(cond[2])
            if cond[1] == ">":
                a, b = s, min(e, thresh)
                if a <= b:
                    out.append((a, b))
                for ns, ne in rev_base(s, e, ins[:3]):
                    a, b = max(ns, thresh + 1), ne
                    if a <= b:
                        out.append((a, b))
            else:
                a, b = max(s, thresh), e
                if a <= b:
                    out.append((a, b))
                for ns, ne in rev_base(s, e, ins[:3]):
                    a, b = ns, min(ne, thresh - 1)
                    if a <= b:
                        out.append((a, b))
    return _d11_merge(out)


def _d11_run_forward(lines: list[str], start_acc: int = 2026) -> int:
    acc = start_acc
    for line in lines:
        ins = line.split("=")[1].split()
        if len(ins) == 3:
            acc = acc + int(ins[2]) if ins[1] == "+" else int(ins[0]) - acc
        else:
            cond = ins[4:]
            ok = acc > int(cond[2]) if cond[1] == ">" else acc < int(cond[2])
            if ok:
                acc = acc + int(ins[2]) if ins[1] == "+" else int(ins[0]) - acc
    return acc


def generate_day11(rng: random.Random) -> str:
    # Build 120 instructions bottom-up while tracking exact Part 2 intervals so:
    # - conditionals (~55-60%) are distributed evenly across the ENTIRE program
    #   (including the first 30 lines shown first in Part 1!)
    # - Part 1 has a rich mix of shifts, reflections, executed conditionals, and
    #   skipped conditionals right from the opening instructions
    # - Part 2 intervals widen beyond single points (real [a, b] segments) and
    #   grow smoothly past MAX_EXACT_INTERVALS (80) while staying <= 400 intervals.
    num_instructions = 120

    for _outer in range(40):
        rev_lines: list[str] = []
        intervals: list[tuple[int, int]] = [(2026, 2026)]

        for step in range(num_instructions):
            lo = intervals[0][0]
            hi = intervals[-1][1]
            count = len(intervals)
            progress = step / max(1, num_instructions - 1)
            # Smoothly rising cap so conditionals stay active through step 119
            # (which becomes line 1 after reversing!).
            soft_cap = int(12 + progress * 270)
            hard_cap = 380

            want_cond = rng.random() < 0.58
            chosen_line: str | None = None
            chosen_next: list[tuple[int, int]] | None = None

            for _ in range(60):
                if not want_cond:
                    if rng.random() < 0.56:
                        delta = rng.choice([-1, 1]) * rng.randint(15, 750)
                        cand = f"acc = acc + {delta}"
                    else:
                        center = rng.randint(-6000, 12000)
                        cand = f"acc = {center} - acc"
                else:
                    op_is_add = rng.random() < 0.56
                    cmp_op = ">" if rng.random() < 0.5 else "<"

                    if step < 20 and rng.random() < 0.5:
                        # Early bottom-up steps: overlap/adjacent shift so reverse
                        # branches merge into genuine multi-value [a, b] segments.
                        sample_iv = rng.choice(intervals)
                        span = max(1, sample_iv[1] - sample_iv[0] + 1)
                        shift = rng.randint(1, min(span, 12))
                        if cmp_op == ">":
                            thresh = sample_iv[1]
                            cand = f"acc = acc + {-shift} if acc > {thresh}"
                        else:
                            thresh = sample_iv[0]
                            cand = f"acc = acc + {shift} if acc < {thresh}"
                    elif count >= soft_cap:
                        # Keep interval count bounded while STILL emitting realistic
                        # conditionals (pick threshold near an outer interval or
                        # within a couple thousand of the current band).
                        edge_pick = rng.random()
                        if edge_pick < 0.55:
                            sample_iv = intervals[0] if cmp_op == "<" else intervals[-1]
                            thresh = rng.randint(sample_iv[0] - 200, sample_iv[1] + 200)
                        else:
                            thresh = rng.randint(lo - 1500, hi + 1500)
                        if op_is_add:
                            delta = rng.choice([-1, 1]) * rng.randint(20, 480)
                            cand = f"acc = acc + {delta} if acc {cmp_op} {thresh}"
                        else:
                            c_val = 2 * thresh + rng.choice([-1, 1]) * rng.randint(20, 400)
                            cand = f"acc = {c_val} - acc if acc {cmp_op} {thresh}"
                    else:
                        sample_iv = rng.choice(intervals)
                        thresh = rng.randint(sample_iv[0] - 25, sample_iv[1] + 25)
                        if op_is_add:
                            delta = rng.choice([-1, 1]) * rng.randint(15, 240)
                            cand = f"acc = acc + {delta} if acc {cmp_op} {thresh}"
                        else:
                            c_val = 2 * thresh + rng.choice([-1, 1]) * rng.randint(15, 200)
                            cand = f"acc = {c_val} - acc if acc {cmp_op} {thresh}"

                nxt = _d11_reverse_step(intervals, cand)
                if not nxt:
                    continue
                if len(nxt) > hard_cap:
                    continue
                if want_cond and count >= soft_cap and len(nxt) > count + 12:
                    continue
                if abs(nxt[0][0]) > 250_000 or abs(nxt[-1][1]) > 250_000:
                    continue
                # Prevent collapsing too early before crossing MAX_EXACT_INTERVALS (80)
                if step < 75 and count < 100 and len(nxt) < count:
                    continue
                chosen_line = cand
                chosen_next = nxt
                break

            if chosen_line is None or chosen_next is None:
                delta = rng.choice([-1, 1]) * rng.randint(25, 350)
                chosen_line = f"acc = acc + {delta}"
                chosen_next = _d11_reverse_step(intervals, chosen_line)

            rev_lines.append(chosen_line)
            intervals = chosen_next

        lines = list(reversed(rev_lines))

        # Verify Part 1 forward behavior (especially the opening 30 lines!)
        acc = 2026
        first30_cond = 0
        first30_exec = 0
        first30_skip = 0
        total_cond = 0
        total_skip = 0
        for idx, line in enumerate(lines):
            ins = line.split("=")[1].split()
            if len(ins) > 3:
                total_cond += 1
                cond = ins[4:]
                passed = (acc > int(cond[2])) if cond[1] == ">" else (acc < int(cond[2]))
                if idx < 30:
                    first30_cond += 1
                    if passed:
                        first30_exec += 1
                    else:
                        first30_skip += 1
                if not passed:
                    total_skip += 1
                if passed:
                    acc = acc + int(ins[2]) if ins[1] == "+" else int(ins[0]) - acc
            else:
                acc = acc + int(ins[2]) if ins[1] == "+" else int(ins[0]) - acc

        total_ids = sum(e - s + 1 for s, e in intervals)
        if (
            acc != 0
            and acc != 2026
            and len(intervals) >= 95
            and total_ids > len(intervals)
            and total_cond >= 55
            and total_skip >= 18
            and first30_cond >= 12
            and first30_exec >= 4
            and first30_skip >= 4
        ):
            return "\n".join(lines)

    raise RuntimeError("Failed to generate a balanced Day 11 program")


# ---------------------------------------------------------------------------
# Day 12 — Unfathomable Workshop (11x11 fractal rooms, 9-level compression)
# ---------------------------------------------------------------------------
def _make_mundane_maze(
    size: int,
    connected_groups: list[tuple[str, ...]],
    rng: random.Random,
) -> list[str]:
    """Build a size x size mundane grid with exactly 1 '.' per N/S/E/W border (at mid)
    and internal corridors matching the exact desired gate connectivity groups."""
    mid = size // 2
    grid = [["#" for _ in range(size)] for _ in range(size)]

    gate_pos = {
        "N": (0, mid),
        "S": (size - 1, mid),
        "W": (mid, 0),
        "E": (mid, size - 1),
    }
    inner_pos = {
        "N": (1, mid),
        "S": (size - 2, mid),
        "W": (mid, 1),
        "E": (mid, size - 2),
    }

    # Always open the 4 border gates (required by solution.py .index("."))
    for pos in gate_pos.values():
        grid[pos[0]][pos[1]] = "."

    if not connected_groups:
        # Blocker room: all 4 gates are dead ends; add decorative inner pockets
        for r in range(2, size - 2):
            for c in range(2, size - 2):
                if (r + c) % 3 == 0:
                    grid[r][c] = "."
        return ["".join(row) for row in grid]

    # Carve each connected group in its own disjoint region
    if len(connected_groups) == 1:
        grp = set(connected_groups[0])
        # Build a spanning-tree maze inside (1..size-2, 1..size-2) on odd coords
        for g in grp:
            ir, ic = inner_pos[g]
            grid[ir][ic] = "."

        # Connect active inner_pos cells to the central hub (mid, mid) via winding corridors
        def carve_path(a: tuple[int, int], b: tuple[int, int], bend_r: int, bend_c: int) -> None:
            r, c = a
            grid[r][c] = "."
            while r != bend_r:
                r += 1 if bend_r > r else -1
                grid[r][c] = "."
            while c != bend_c:
                c += 1 if bend_c > c else -1
                grid[r][c] = "."
            while r != b[0]:
                r += 1 if b[0] > r else -1
                grid[r][c] = "."
            while c != b[1]:
                c += 1 if b[1] > c else -1
                grid[r][c] = "."

        hub = (mid, mid)
        for g in sorted(grp):
            # Slight detour bend within safe interior (avoiding inactive gate inner_pos)
            ir, ic = inner_pos[g]
            bend_r = rng.randint(2, size - 3)
            bend_c = rng.randint(2, size - 3)
            carve_path((ir, ic), hub, bend_r, bend_c)

        # Ensure inactive gates stay strictly walled off at their inner_pos
        for g in ("N", "S", "E", "W"):
            if g not in grp:
                ir, ic = inner_pos[g]
                grid[ir][ic] = "#"
    else:
        # Two disjoint elbow pairs: either (N,E)+(W,S) or (N,W)+(S,E)
        pair_set = {frozenset(g) for g in connected_groups}
        if pair_set == {frozenset({"N", "E"}), frozenset({"W", "S"})}:
            # Upper-right elbow N(1,mid) -> E(mid, size-2) staying strictly above diagonal r+c <= size-2
            for r in range(1, mid):
                grid[r][mid] = "."
            for c in range(mid, size - 1):
                grid[mid - 1][c] = "."
            grid[mid][size - 2] = "."
            # Add a scenic detour in upper-right quadrant
            for r in range(1, mid - 1):
                grid[r][size - 2] = "."
            for c in range(mid + 1, size - 1):
                grid[1][c] = "."

            # Lower-left elbow W(mid,1) -> S(size-2, mid) staying strictly below diagonal
            for c in range(1, mid):
                grid[mid][c] = "."
            for r in range(mid, size - 1):
                grid[r][mid - 1] = "."
            grid[size - 2][mid] = "."
            # Scenic detour in lower-left quadrant
            for r in range(mid + 1, size - 1):
                grid[r][1] = "."
            for c in range(1, mid - 1):
                grid[size - 2][c] = "."
        elif pair_set == {frozenset({"N", "W"}), frozenset({"S", "E"})}:
            # Upper-left elbow N(1,mid) -> W(mid,1)
            for r in range(1, mid):
                grid[r][mid] = "."
            for c in range(1, mid + 1):
                grid[mid - 1][c] = "."
            grid[mid][1] = "."
            for r in range(1, mid - 1):
                grid[r][1] = "."
            for c in range(1, mid):
                grid[1][c] = "."

            # Lower-right elbow E(mid,size-2) -> S(size-2,mid)
            for c in range(mid + 1, size - 1):
                grid[mid][c] = "."
            for r in range(mid, size - 1):
                grid[r][mid + 1] = "."
            grid[size - 2][mid] = "."
            for r in range(mid + 1, size - 1):
                grid[r][size - 2] = "."
            for c in range(mid + 1, size - 1):
                grid[size - 2][c] = "."
        else:
            raise ValueError(f"Unsupported disjoint groups: {connected_groups}")

    return ["".join(row) for row in grid]


def _make_recursive_grid(
    size: int,
    open_faces: set[str],
    interior_pool: list[str],
    corridor_rooms: list[str],
    rng: random.Random,
    extra_we_rows: list[int] | None = None,
) -> list[str]:
    """Create a size x size recursive room layout with blocker '0' along borders
    except at the designated open face doorways (preventing exponential gate blowup
    over 9 recursive levels while keeping interior routes rich and varied)."""
    mid = size // 2
    grid = [["0" for _ in range(size)] for _ in range(size)]

    # Fill interior (1..size-2, 1..size-2) with a mix of rooms and blockers
    for r in range(1, size - 1):
        for c in range(1, size - 1):
            grid[r][c] = rng.choice(interior_pool)

    # Guarantee connected paths between all open face doorways through corridor_rooms
    door_coords = {
        "N": (0, mid),
        "S": (size - 1, mid),
        "W": (mid, 0),
        "E": (mid, size - 1),
    }

    hub_r = rng.randint(2, size - 3)
    hub_c = rng.randint(2, size - 3)
    grid[hub_r][hub_c] = rng.choice(corridor_rooms)

    def lay_corridor(a: tuple[int, int], b: tuple[int, int]) -> None:
        r, c = a
        grid[r][c] = rng.choice(corridor_rooms)
        while r != b[0]:
            r += 1 if b[0] > r else -1
            grid[r][c] = rng.choice(corridor_rooms)
        while c != b[1]:
            c += 1 if b[1] > c else -1
            grid[r][c] = rng.choice(corridor_rooms)

    for face in sorted(open_faces):
        dr, dc = door_coords[face]
        # Step inward 1 cell before routing to hub so borders stay strictly '0'
        in_r = 1 if face == "N" else size - 2 if face == "S" else dr
        in_c = 1 if face == "W" else size - 2 if face == "E" else dc
        grid[dr][dc] = rng.choice(corridor_rooms)
        lay_corridor((in_r, in_c), (hub_r, hub_c))

    # Optional secondary W/E doorways (used only on top room 'T' with non-'T' sub-rooms
    # so gate count stays bounded while Dijkstra compares multiple W->E entry/exit pairs)
    if extra_we_rows:
        for row_idx in extra_we_rows:
            grid[row_idx][0] = rng.choice(corridor_rooms)
            grid[row_idx][size - 1] = rng.choice(corridor_rooms)
            lay_corridor((row_idx, 1), (hub_r, hub_c))
            lay_corridor((row_idx, size - 2), (hub_r, hub_c))

    return ["".join(row) for row in grid]


def generate_day12(rng: random.Random) -> str:
    # 8 rooms of size 11x11:
    #   'T' (root, all 4 gates + 2 extra W/E doors using non-T rooms)
    #   'C' (4-way hub), 'A' (N-E & W-S elbows), 'B' (N-W & S-E elbows),
    #   'a' (N-S-E T-junction), 'b' (N-S-W T-junction), 'c' (N-W-E T-junction),
    #   '0' (blocker room — all 4 gates dead-end)
    size = 11

    mundane_specs: dict[str, list[tuple[str, ...]]] = {
        "T": [("N", "S", "E", "W")],
        "C": [("N", "S", "E", "W")],
        "A": [("N", "E"), ("W", "S")],
        "B": [("N", "W"), ("S", "E")],
        "a": [("N", "S", "E")],
        "b": [("N", "S", "W")],
        "c": [("N", "W", "E")],
        "0": [],
    }

    # Rooms safe to place on guaranteed 4-way corridors without breaking W/E/N/S
    # Note: 'C' connects all 4 faces; 'A'/'B'/'a'/'b'/'c'/'T' populate the rest of
    # the interior so Dijkstra explores alternate routes and detours.
    hub_corridors = ["C"]
    # Interior pools give rich variety of T-junctions, elbows, hubs, and blockers
    active_pool = ["C", "A", "B", "a", "b", "c", "0", "0"]

    rec_specs: dict[str, tuple[set[str], list[str], list[str] | None]] = {
        "T": ({"N", "S", "E", "W"}, hub_corridors, [2, size - 3]),
        "C": ({"N", "S", "E", "W"}, hub_corridors, None),
        "A": ({"N", "E", "W", "S"}, hub_corridors, None),
        "B": ({"N", "W", "S", "E"}, hub_corridors, None),
        "a": ({"N", "S", "E"}, hub_corridors, None),
        "b": ({"N", "S", "W"}, hub_corridors, None),
        "c": ({"N", "W", "E"}, hub_corridors, None),
        "0": (set(), ["0"], None),
    }

    blocks: list[str] = []
    for name in ("T", "C", "A", "B", "a", "b", "c", "0"):
        open_faces, corr_rooms, extra_we = rec_specs[name]
        if name == "0":
            rec_grid = ["0" * size for _ in range(size)]
        else:
            rec_grid = _make_recursive_grid(
                size=size,
                open_faces=open_faces,
                interior_pool=active_pool + (["T"] if name in ("A", "B") else []),
                corridor_rooms=corr_rooms,
                rng=rng,
                extra_we_rows=extra_we,
            )
        mun_grid = _make_mundane_maze(size, mundane_specs[name], rng)
        block = (
            f'Room "{name}":\n\n'
            + "\n".join(rec_grid)
            + "\n\n"
            + "\n".join(mun_grid)
        )
        blocks.append(block)

    return "\n\n\n".join(blocks)


GENERATORS = {
    1: generate_day01,
    2: generate_day02,
    3: generate_day03,
    4: generate_day04,
    5: generate_day05,
    6: generate_day06,
    7: generate_day07,
    8: generate_day08,
    9: generate_day09,
    10: generate_day10,
    11: generate_day11,
    12: generate_day12,
}


def main() -> None:
    for day, gen_fn in GENERATORS.items():
        day_dir = BASE_DIR / f"day{day:02d}"
        out_path = day_dir / "synthetic.txt"
        content = gen_fn(rng_for_day(day))
        out_path.write_text(content + "\n", encoding="utf-8", newline="\n")
        line_count = len(content.splitlines())
        byte_size = out_path.stat().st_size
        print(f"Generated {out_path.relative_to(BASE_DIR)}: {byte_size:,} B ({line_count:,} lines)")


if __name__ == "__main__":
    main()
