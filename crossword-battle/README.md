# Crossword Battle

A real-time English crossword race for 2–4 players. The room creator
can play or host without occupying a seat. A game lasts ten minutes or until
the last word is claimed. One word earns one point, and a wrong guess blocks
submissions for three seconds. The results screen includes Ukrainian glosses
and English examples.

## Run locally

Use Node.js 22.19+ and npm. Start both processes in separate terminals from
the project root. No cloud credentials are needed for development.

```sh
cd server
npm ci
npm run dev
```

```sh
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:4417`. Vite forwards `/ws/` to local Wrangler on
port 9127. The initial practice game uses a dedicated local puzzle with
three bot answers already on the board; the timer starts on interaction.
Game settings → Restart game clears the practice board.

Select **Beginner**, **Middle**, or **Advanced** above the practice board.
Each level has a separate vocabulary and the browser remembers the practice
level. In multiplayer the host picks the level at creation, in the lobby or
when choosing a new crossword. A change during play starts a fresh round
in the same room. Restarting replays the same crossword at the same level.

For local multiplayer, set `ADMIN_PASSWORD` in `server/.dev.vars` (ignored
by Git) before starting Wrangler. Without a password the server refuses
room creation. The deployed Worker uses a Cloudflare encrypted secret,
not a frontend environment variable. Choose **Play with friends → Create
room** and enter the admin password. Guests only need an invitation link
or code, not the password. Use **Start game** with at least
two players. Keep the host tab open: the host credential is kept in that
tab's session storage, never in the invitation URL. Reloading the tab
reconnects to the same seat. There is no account or host recovery service.
Treat the invite as private; anyone with the code may join an open seat
in the lobby.

Click a word, type its answer and press Enter or Submit. Use Tab to advance,
Space to switch directions on a crossing, or the arrows beside the clue.
Drafts stay private. A shared cell shows both owners' colors. Click a player's
card to see their words. The host can pause, restart, reset scores, remove
players, end and reveal the answers, or pick a different crossword.

## Design and checks

- `frontend/`: React, Vite, TypeScript, Tailwind and shadcn/ui. Run
  `npm run lint` and `npm run build` here.
- [Room server](server/README.md): a Worker routes WebSocket upgrades to
  one SQLite-backed Durable Object per room. The first correct submission
  processed by that object wins. KV supplies puzzles, never live scores.
  Run `npm run check`, `npm test` and `npm run build` in `server/`.
- [Puzzle pack](puzzles/README.md): 50 multiplayer boards per level.
  Run `python3 -B -m unittest discover -s puzzles -v` from the root.
  Only the dedicated practice puzzles belong in the browser bundle.

## Hosting

`netlify.toml` builds the client in `frontend/` and publishes only `dist/`.
Use the exact Netlify site origin for the Worker's `FRONTEND_ORIGIN` and
follow the [Worker and KV setup](server/README.md#production-commands).
Set `VITE_GAME_SERVER` in the Netlify build environment to the public
`wss://` Worker origin without a trailing slash, then build the client.
This value is public, **not** an API key. The frontend and Worker require
separate deployments; publishing just the client won't provide live rooms.
