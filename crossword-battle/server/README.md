# Crossword room server

One Cloudflare Worker routes `GET /ws/:code` WebSocket upgrades to one SQLite-backed Durable Object per six-character uppercase alphanumeric room code. The server is authoritative for identities, answers, points, timing, and active selections. It does not serve the frontend.

## Local development

Run from `server/` with Node.js 22.19+ and npm. The sibling file `../puzzles/boards.json` must exist before compiling. For local hosting only, define `ADMIN_PASSWORD` in the ignored `server/.dev.vars` file. Tests inject a temporary secret.

```sh
npm ci
npm run check   # generate Wrangler types and type-check server and tests
npm test        # local workerd integration tests, no credentials needed
npm run build   # local Wrangler dry run only
npm run dev     # ws://127.0.0.1:9127/ws/ABC123
```

Forward `/ws` from the frontend's development server to `http://127.0.0.1:9127` with WebSocket proxying enabled. No origin configuration is needed for a same-origin Vite proxy. Wrangler uses local bindings and persists room state under `.wrangler/`. An absent `PUZZLES` binding or missing `boards` key uses the bundled JSON. Provide at least two distinct puzzle IDs for `new` to have another board to choose from.

## Wire contract

Import types only from [`protocol.ts`](./protocol.ts). Send a JSON `join` as the first frame within 15 seconds. For example, the host client generates a private token once per room using `crypto.getRandomValues`:

```js
const token = Array.from(crypto.getRandomValues(new Uint8Array(32)),
  n => n.toString(16).padStart(2, "0")).join("");
socket.send(JSON.stringify({ type: "join", name: "Alex", token, create: true, hostOnly: false, adminPassword }));
```

Read `adminPassword` from the hosting form only when creating a room. Set or rotate the deployed secret with `npx wrangler secret put ADMIN_PASSWORD` using its interactive prompt. It must not appear in the browser build, URLs, or session storage. A new room cannot be created without this secret. Share the **room code only**, never the token. Guests use their own tokens and `create: false`. Reconnect with the same token to recover a seat, host privileges, score and any remaining cooldown. No cookies are used. The creator is either a player or an administrator without a seat (`hostOnly: true`). Only the session token's digest is stored in SQLite, never the password.

- A `state` event includes `you` (player ID or `null`), `admin`, and the current `state`. Lobby clues are blank. Unsolved answers stay private until the end; translations and examples appear only then.
- Two to four connected players can start. Send `select` with an entry ID, or `guess` with `id`, `answer` and the current `round`. The first correct guess earns one point. A single synchronous SQLite write records ownership and score. A wrong guess returns `wrong` with a three-second `until` deadline. All timestamps are Unix milliseconds.
- `start` begins ten minutes of play. `pause` freezes `remainingMs`; `resume` sets a new `endsAt`. The room alarm ends the game even without clients. Incoming guesses also check the deadline. Solving the last entry, `end` and `reveal` finish the round.
- A host can include `difficulty: "beginner" | "middle" | "advanced"` on creation or `new`. It defaults to Advanced for older rooms and clients. The server chooses from the matching catalog and broadcasts the level to all players.
- `restart` starts the same board again. `new` returns to a lobby with a different board. Both increment `round` outside the lobby and clear scores and solved entries. `reset` only clears scores. `kick` requires a `playerId` and closes that player's sockets. New players enter only in the lobby.
- Stop retrying on `error` with `fatal: true`. Limits per room: 24 simultaneous sockets, 24 upgrade attempts per five seconds, two tabs per identity (newer replaces older), and the 64 most recently removed token digests. A kick blocks that credential, not a person using a fresh identity. Each socket has a 24-message burst allowance refilling at ten per second.

## Production commands

These operations modify the selected Cloudflare account. From `server/`, authenticate Wrangler and confirm the intended account before running them. For a new KV namespace:

```sh
npx wrangler whoami
npx wrangler kv namespace create crossword-puzzles
```

Add the returned `id` to the `PUZZLES` entry in `wrangler.jsonc`. Set `vars.FRONTEND_ORIGIN` to the **exact** production frontend origin (for example `https://my-site.netlify.app`, no trailing slash, path or wildcard). Leave it empty for same-origin access only. A cross-site WebSocket upgrade bearing `Sec-Fetch-Site` requires the configured `Origin` match. The handshake does not confer any host privileges.

```sh
npx wrangler kv key put boards --binding PUZZLES --path ../puzzles/boards.json --remote
npx wrangler kv key put boards-beginner --binding PUZZLES --path ../puzzles/beginner.json --remote
npx wrangler kv key put boards-middle --binding PUZZLES --path ../puzzles/middle.json --remote
npm run check
npm test
npm run build
npx wrangler deploy
```

The Worker applies the `GameRoom` SQLite migration at deployment. Connect the frontend to `wss://<deployed-worker-host>/ws/:code`. Use the KV command again to refresh the catalog. Existing rounds retain the selected board in SQLite; rooms read KV at creation and on `new`. Keep the puzzle file out of public frontend assets.

References: [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), [Durable Object tests](https://developers.cloudflare.com/durable-objects/examples/testing-with-durable-objects/), [KV commands](https://developers.cloudflare.com/kv/reference/kv-commands/).
