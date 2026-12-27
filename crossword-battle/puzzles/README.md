# Crossword pack

Each level has an independent word bank and 50 multiplayer boards. The
generator maps `beginner.txt` to `beginner.json`, `middle.txt` to
`middle.json`, and the original Advanced bank `words.txt` to `boards.json`.
The packs target A1–A2, B1–B2 and C1–C2 respectively, without claiming
formal CEFR ratings. Every answer includes a Ukrainian gloss and an example.
Only `frontend/src/training.json` and the original Advanced introduction
in `frontend/src/practice.json` are meant for client-side play.

From the project root, using Python 3.9+ with no extra packages:

```sh
python3 -B puzzles/generate.py
python3 -B -m unittest discover -s puzzles -v
```

Edit the corresponding text file as UTF-8, one `ANSWER|definition|translation|example` per
line. Keep the exact headword in the example but out of the definition.
The fixed seed and input order determine the grids. Changing a gloss or
example alone does not change the layouts. Adding or reordering answers
can change all boards, so version any saved progress accordingly.

Each entry starts at its zero-based `row` and `col`. Across and down entries
starting on the same cell share a number. Entry IDs such as `2a` are unique
within a board, not across the pack.

The generator places words at matching letters, trying rotated pairs for
the first Advanced board and favouring less-used words thereafter. Tests reconstruct
all letter runs, check the crossing graph, validate the text fields and
compare the exported boards against a fresh generation.
