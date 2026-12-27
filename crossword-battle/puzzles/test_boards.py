"""Verify the published JSON independently of the generator's placement logic."""

import json
import re
import unittest
from collections import Counter, defaultdict

from generate import ROOT, LEVELS, load_bank, generate_level


AXES = {"across": (0, 1), "down": (1, 0)}


class CrosswordTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.banks = {level: load_bank(level) for level in LEVELS}
        cls.bank = {key: info for bank in cls.banks.values() for key, info in bank.items()}
        cls.packs = {level: json.loads((ROOT / filename).read_text(encoding="utf8"))
                     for level, filename in zip(LEVELS, ("beginner.json", "middle.json", "boards.json"))}
        cls.boards = cls.packs["advanced"]
        cls.practice = json.loads((ROOT.parent / "frontend/src/training.json").read_text(encoding="utf8"))

    def test_vocabulary(self):
        self.assertGreaterEqual(len(self.banks["advanced"]), 300)
        self.assertEqual(len(self.bank), sum(map(len, self.banks.values())))
        intro = json.loads((ROOT.parent / "frontend/src/practice.json").read_text(encoding="utf8"))
        for entry in intro["entries"]:
            self.assertNotIn(entry["answer"], self.banks["beginner"])
            self.assertNotIn(entry["answer"], self.banks["middle"])
        for key in ("clue", "example"):
            self.assertEqual(len({info[key] for info in self.bank.values()}), len(self.bank))
        for word, info in self.bank.items():
            with self.subTest(word=word):
                self.assertRegex(word, r"^[A-Z]{3,15}$")
                self.assertRegex(info["translation"], r"^[А-ЩЬЮЯЄІЇҐа-щьюяєіїґ’ ,\-]+$")
                self.assertRegex(info["clue"], r"^[A-Z].{10,}\.$")
                self.assertRegex(info["example"], r"^[A-Z].{10,}[.?]$")
                answer = re.compile(rf"\b{word}\b", re.IGNORECASE)
                self.assertNotRegex(info["clue"], answer)
                self.assertRegex(info["example"], answer)

    def test_coverage(self):
        self.assertEqual(len(self.boards), 50)
        usage = Counter()
        previous = set()
        for n, board in enumerate(self.boards, start=1):
            self.assertEqual(board["id"], str(n))
            answers = {e["answer"] for e in board["entries"]}
            self.assertEqual(len(answers), len(board["entries"]))
            self.assertLessEqual(len(answers & previous), 2)
            usage.update(answers)
            previous = answers
        self.assertEqual(usage.keys(), self.banks["advanced"].keys())
        self.assertLessEqual(max(usage.values()) - min(usage.values()), 1)

    def test_grids(self):
        ids = set()
        for level in LEVELS:
            self.assertGreaterEqual(len(self.banks[level]), 200)
            self.assertEqual(len(self.packs[level]), 50)
            live = {e["answer"] for b in self.packs[level] for e in b["entries"]}
            self.assertEqual(live, self.banks[level].keys())
            for board in self.packs[level] + self.practice[level]:
                with self.subTest(board=board["id"]):
                    self.assertNotIn(board["id"], ids)
                    ids.add(board["id"])
                    self.assertTrue(all(e["answer"] in live for e in board["entries"]))
                    self.check_board(board)

    def check_board(self, board):
        rows, cols, entries = board["rows"], board["cols"], board["entries"]
        self.assertTrue(10 <= rows <= 15 and 10 <= cols <= 15)
        self.assertTrue(15 <= len(entries) <= 20)
        starts = sorted({(e["row"], e["col"]) for e in entries})
        letters, owners, declared = {}, defaultdict(dict), set()
        for e in entries:
            start = e["row"], e["col"]
            answer, direction = e["answer"], e["direction"]
            n = starts.index(start) + 1
            self.assertEqual(e["number"], n)
            self.assertEqual(e["id"], f"{n}{direction[0]}")
            for key, value in self.bank[answer].items():
                self.assertEqual(e[key], value)
            dr, dc = AXES[direction]
            declared.add((start, direction, answer))
            for i, letter in enumerate(answer):
                pos = start[0] + dr * i, start[1] + dc * i
                self.assertTrue(0 <= pos[0] < rows and 0 <= pos[1] < cols)
                self.assertEqual(letters.setdefault(pos, letter), letter)
                self.assertNotIn(direction, owners[pos])
                owners[pos][direction] = e["id"]

        # Every contiguous run must be a declared entry, with no touching
        # parallel words, accidental two-letter runs or end-to-end joins.
        observed = set()
        for r, c in letters:
            for direction, (dr, dc) in AXES.items():
                if (r - dr, c - dc) in letters:
                    continue
                y, x, word = r, c, ""
                while (y, x) in letters:
                    word += letters[y, x]
                    y, x = y + dr, x + dc
                if len(word) > 1:
                    observed.add(((r, c), direction, word))
        self.assertEqual(observed, declared)

        # Traverse the word graph via shared letters only.
        neighbours = defaultdict(set)
        for cell in owners.values():
            if len(cell) == 2:
                a, b = cell.values()
                neighbours[a].add(b)
                neighbours[b].add(a)
        seen, pending = set(), [entries[0]["id"]]
        while pending:
            node = pending.pop()
            if node not in seen:
                seen.add(node)
                pending.extend(neighbours[node])
        self.assertEqual(len(seen), len(entries))
        self.assertGreater(sum(len(v) == 2 for v in owners.values()), len(entries))

        if board["id"] == "1":
            self.assertEqual((rows, cols, len(entries)), (15, 15, 19))
            self.assertEqual(set(letters), {(14 - r, 14 - c) for r, c in letters})

    def test_reproducible(self):
        for level in LEVELS:
            self.assertEqual((self.packs[level], self.practice[level]), generate_level(level))


if __name__ == "__main__":
    unittest.main()
