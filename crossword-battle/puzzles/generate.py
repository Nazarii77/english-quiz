"""Generate the static crossword pack using only the Python standard library."""

import json
import random
from collections import Counter, defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parent
SIZE = 15
COUNT = 50
LEVELS = ("beginner", "middle", "advanced")
PRACTICE_COUNT = 3


def load_bank(level="advanced"):
    bank = {}
    source = "words.txt" if level == "advanced" else f"{level}.txt"
    for line in (ROOT / source).read_text(encoding="utf8").splitlines():
        answer, clue, translation, example = line.split("|")
        if answer in bank:
            raise ValueError(f"Duplicate answer: {answer}")
        bank[answer] = dict(clue=clue, translation=translation, example=example)
    return bank


def positions(row, col, down, word):
    return [(row + down * i, col + (1 - down) * i) for i in range(len(word))]


def fit(grid, row, col, down, word):
    """Return number of crossings; zero also rules out any illegal placement."""
    dr, dc = down, 1 - down
    end = row + dr * len(word), col + dc * len(word)
    if row < 0 or col < 0 or end[0] > SIZE - dc or end[1] > SIZE - dr:
        return 0
    if (row - dr, col - dc) in grid or end in grid:
        return 0
    crosses = 0
    for letter in word:
        if (row, col) in grid:
            if grid[row, col] != (letter, 1 - down):
                return 0
            crosses += 1
        elif (row - dc, col - dr) in grid or (row + dc, col + dr) in grid:
            return 0
        row, col = row + dr, col + dc
    return crosses


def candidates(grid, index, used):
    # Anchor every new entry at a free crossing, never a disconnected island.
    for (r, c), (letter, axis) in grid.items():
        if axis == -1:
            continue
        for word, offset in index[letter]:
            if word in used:
                continue
            move = (r - (1 - axis) * offset, c - axis * offset, 1 - axis, word)
            crosses = fit(grid, *move)
            if crosses:
                yield move, crosses


def place(grid, move):
    for pos, letter in zip(positions(*move), move[3]):
        grid[pos] = (letter, -1 if pos in grid else move[2])


def paired_moves(grid, options, rng):
    """For the opening puzzle, add matching slots in opposite quadrants."""
    slots = defaultdict(list)
    for (r, c, down, word), crosses in options:
        slots[r, c, down, len(word)].append((word, crosses))
    for (r, c, down, length), choices in slots.items():
        y = SIZE - 1 - r - down * (length - 1)
        x = SIZE - 1 - c - (1 - down) * (length - 1)
        mirror = slots.get((y, x, down, length))
        if not mirror or (r, c) >= (y, x):
            continue
        word, crosses = rng.choice(choices)
        partner, _ = rng.choice(mirror)
        first = r, c, down, word
        second = y, x, down, partner
        trial = grid.copy()
        place(trial, first)
        if word != partner and fit(trial, *second):
            yield [first, second], crosses


def generate(words, rng, first, usage, symmetric=False):
    index = defaultdict(list)
    for word in words:
        for i, letter in enumerate(word):
            index[letter].append((word, i))
    layout = [(SIZE // 2, (SIZE - len(first)) // 2, 0, first)]
    grid = {}
    used = {first}
    place(grid, layout[0])
    while len(layout) < (19 if symmetric else 20):
        options = candidates(grid, index, used)
        groups = (paired_moves(grid, options, rng) if symmetric
                  else (([move], n) for move, n in options))
        best, chosen = float("-inf"), None
        for group, crosses in groups:
            word = group[0][3]
            score = 6 * crosses + rng.random() * 5 + len(word) * 0.32 - usage[word] * 2
            if score > best:
                best, chosen = score, group
        if chosen is None:
            break
        for move in chosen:
            layout.append(move)
            used.add(move[3])
            place(grid, move)
    crossings = sum(axis == -1 for _, axis in grid.values())
    score = 5 * len(layout) + crossings * 4 + len(grid) - 3 * sum(usage[w] for w in used)
    return score, layout


def board(layout, bank, number):
    entries = []
    top = min(r for r, *_ in layout)
    left = min(c for _, c, *_ in layout)
    coordinates = [pos for move in layout for pos in positions(*move)]
    rows = max(r for r, _ in coordinates) - top + 1
    cols = max(c for _, c in coordinates) - left + 1
    starts = {}
    for row, col, down, answer in sorted(layout):
        n = starts.setdefault((row, col), len(starts) + 1)
        direction = "down" if down else "across"
        entries.append(dict(id=f"{n}{direction[0]}", number=n, row=row - top,
                            col=col - left, direction=direction, answer=answer, **bank[answer]))
    return dict(id=str(number), rows=rows, cols=cols, entries=entries)


def pack(bank, count=COUNT, seed=2026, symmetric=True):
    rng = random.Random(seed)
    usage = Counter()
    centres = [w for w in bank if len(w) in (7, 9)]
    boards = []
    if symmetric:
        _, first = max(generate(bank, rng, rng.choice(centres), usage, symmetric=True)
                       for _ in range(24))
        boards.append(board(first, bank, 1))
        usage.update(move[3] for move in first)
    for number in range(len(boards) + 1, count + 1):
        # Prefer the least-seen answers, breaking ties differently on every try.
        choices = []
        for _ in range(12 if symmetric else 60):
            words = sorted(bank, key=lambda w: (usage[w], rng.random()))[:70 if symmetric else 110]
            score, layout = generate(words, rng, words[0], usage)
            if not symmetric:
                # Shorter words need extra trials to give the grid multiple crossing loops.
                squares = {pos for move in layout for pos in positions(*move)}
                crossings = sum(len(move[3]) for move in layout) - len(squares)
                if crossings <= len(layout):
                    continue
            if len(layout) >= 15:
                choices.append((score, layout))
            if len(choices) == 4:
                break
        if not choices:
            raise ValueError(f"No suitable grid for board {number}")
        _, best = max(choices)
        boards.append(board(best, bank, number))
        usage.update(move[3] for move in best)
    if count == COUNT and bank.keys() - usage.keys():
        raise ValueError("Some words were never used")
    return boards


def generate_level(level):
    bank = load_bank(level)
    live = pack(bank, symmetric=level == "advanced")
    practice = pack(bank, count=PRACTICE_COUNT, seed=927, symmetric=False)
    for item in live:
        if level != "advanced":
            item["id"] = f'{level}-{item["id"]}'
    for item in practice:
        item["id"] = f'practice-{level}-{item["id"]}'
    return live, practice


def main():
    practice = {}
    for level in LEVELS:
        boards, practice[level] = generate_level(level)
        filename = "boards.json" if level == "advanced" else f"{level}.json"
        (ROOT / filename).write_text(
            json.dumps(boards, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
        )
    (ROOT.parent / "frontend/src/training.json").write_text(
        json.dumps(practice, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )


if __name__ == "__main__":
    main()
