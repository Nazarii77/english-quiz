import { env, exports } from "cloudflare:workers";
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import type { ClientMessage, GameState, ServerMessage } from "../protocol";
import boards from "../../puzzles/boards.json";
import beginner from "../../puzzles/beginner.json";
import middle from "../../puzzles/middle.json";

const token = () => crypto.randomUUID().replaceAll("-", "");
const code = () => token().slice(0, 6).toUpperCase();
const url = (room: string) => `https://example.org/ws/${room}`;
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.close();
  await env.PUZZLES.delete("boards");
  await env.PUZZLES.delete("boards-beginner");
});

async function connect(room: string) {
  const response = await exports.default.fetch(url(room), { headers: { Upgrade: "websocket" } });
  const ws = response.webSocket!;
  sockets.push(ws);
  const queue: ServerMessage[] = [];
  let wake: () => void;
  ws.addEventListener("message", e => {
    queue.push(JSON.parse(e.data as string));
    wake?.();
  });
  ws.accept();

  async function next<T extends ServerMessage["type"]>(type: T) {
    while (true) {
      if (queue.length === 0) await new Promise<void>(resolve => { wake = resolve; });
      const message = queue.shift()!;
      if (message.type === type) return message as Extract<ServerMessage, { type: T }>;
      if (message.type === "error") throw new Error(message.message);
    }
  }
  return {
    ws, next,
    send: (msg: ClientMessage) => ws.send(JSON.stringify(msg)),
    join(create = false, key = token(), hostOnly = false) {
      this.send({ type: "join", name: create ? "Host" : "Guest", token: key, create, hostOnly,
        adminPassword: create ? env.ADMIN_PASSWORD : undefined });
    },
    async state(matches: (state: GameState) => boolean) {
      while (true) {
        const { state } = await next("state");
        if (matches(state)) return state;
      }
    },
  };
}

async function start() {
  const room = code();
  const host = await connect(room);
  host.join(true);
  const { you } = await host.next("state");
  const guest = await connect(room);
  const key = token();
  guest.join(false, key);
  const { you: guestId } = await guest.next("state");
  host.send({ type: "admin", action: "start" });
  const state = await host.state(s => s.phase === "playing");
  await guest.state(s => s.phase === "playing");
  const entry = boards.find(b => b.id === state.board.id)!.entries[0];
  const guess = { type: "guess", id: entry.id, round: state.round, answer: entry.answer.toLowerCase() } as const;
  return { room, host, guest, key, you, guestId, state, guess };
}

it("keeps the host's chosen level in sync across lobby changes, starts and rematches", async () => {
  const room = code();
  const host = await connect(room);
  await env.PUZZLES.put("boards-beginner", JSON.stringify([beginner[0]]));
  host.send({ type: "join", name: "Host", token: token(), create: true, hostOnly: false,
    difficulty: "beginner", adminPassword: env.ADMIN_PASSWORD });
  const welcome = await host.next("state");
  expect(welcome.state).toMatchObject({ difficulty: "beginner", board: { id: beginner[0].id } });
  const guest = await connect(room);
  guest.join();
  const player = await guest.next("state");
  expect(player.state.difficulty).toBe("beginner");
  guest.send({ type: "admin", action: "new", difficulty: "advanced" });
  expect((await guest.next("error")).message).toMatch(/host/);
  host.send({ type: "admin", action: "new", difficulty: "middle" });
  const lobby = await guest.state(s => s.difficulty === "middle");
  expect(lobby.round).toBe(1);
  expect(lobby.phase).toBe("lobby");
  const puzzle = middle.find(b => b.id === lobby.board.id)!;
  host.send({ type: "admin", action: "start" });
  const started = await guest.state(s => s.phase === "playing");
  expect(started.board.entries.map(e => e.clue)).toEqual(puzzle.entries.map(e => e.clue));
  const { id, answer } = puzzle.entries[0];
  guest.send({ type: "guess", id, answer, round: 1 });
  await host.state(s => s.board.entries[0].owner === player.you);
  host.send({ type: "admin", action: "restart" });
  const restarted = await guest.state(s => s.round === 2);
  expect(restarted).toMatchObject({ difficulty: "middle", board: { id: puzzle.id } });
  host.send({ type: "admin", action: "new" });
  const next = await guest.state(s => s.round === 3);
  expect(next.difficulty).toBe("middle");
  expect(next.board.id).not.toBe(puzzle.id);
  host.send({ type: "admin", action: "new", difficulty: "advanced" });
  const advanced = await guest.state(s => s.difficulty === "advanced");
  expect(boards.some(b => b.id === advanced.board.id)).toBe(true);
});

it("rejects unknown levels and restores older rooms as Advanced", async () => {
  const { host, room } = await start();
  host.ws.send(JSON.stringify({ type: "admin", action: "new", difficulty: "unknown" }));
  expect((await host.next("error")).message).toMatch(/Beginner/);
  await runInDurableObject(env.ROOMS.getByName(room), (_, ctx) => {
    ctx.storage.sql.exec("UPDATE room SET data = json_remove(data, '$.difficulty')");
  });
  host.send({ type: "admin", action: "pause" });
  expect((await host.state(s => s.phase === "paused")).difficulty).toBe("advanced");
});

it("restricts upgrades to valid room codes and rejects cross-site requests", async () => {
  expect((await exports.default.fetch(url("BAD"))).status).toBe(404);
  expect((await exports.default.fetch(url(code()))).status).toBe(426);
  const headers = { Upgrade: "websocket", "Sec-Fetch-Site": "cross-site" };
  expect((await exports.default.fetch(url(code()), { headers })).status).toBe(403);
});

it("requires the admin password before creating a room and never broadcasts it", async () => {
  const room = code();
  for (const adminPassword of [undefined, "", "invalid"]) {
    const attempt = await connect(room);
    attempt.send({ type: "join", name: "Host", token: token(), create: true, hostOnly: false, adminPassword });
    expect(await attempt.next("error")).toMatchObject({ fatal: true, message: expect.stringMatching(/password/) });
  }
  const host = await connect(room);
  host.join(true);
  const welcome = await host.next("state");
  expect(welcome.admin).toBe(true);
  expect(JSON.stringify(welcome)).not.toContain(env.ADMIN_PASSWORD);
  const player = await connect(room);
  player.join();
  expect((await player.next("state")).admin).toBe(false);
});

it("rejects malformed handshakes and allows only one creator to acquire host rights", async () => {
  const room = code();
  for (const invalid of ["{", "x".repeat(2049), '{"type":"admin","action":"start"}']) {
    const client = await connect(room);
    client.ws.send(invalid);
    expect((await client.next("error")).fatal).toBe(true);
  }
  const badToken = await connect(room);
  badToken.join(true, "short");
  expect((await badToken.next("error")).fatal).toBe(true);
  const contenders = await Promise.all([connect(room), connect(room)]);
  const keys = [token(), token()];
  const replies = contenders.map((client, i) => {
    const reply = new Promise<ServerMessage>(resolve => {
      client.ws.addEventListener("message", e => resolve(JSON.parse(e.data as string)), { once: true });
    });
    client.join(true, keys[i]);
    return reply;
  });
  const results = await Promise.all(replies);
  const winner = results.findIndex(m => m.type === "state" && m.admin);
  expect(winner).toBeGreaterThanOrEqual(0);
  expect(results[1 - winner]).toMatchObject({ type: "error", fatal: true });
  const reconnect = await connect(room);
  reconnect.join(false, keys[winner]);
  const host = await reconnect.next("state");
  expect(host.admin).toBe(true);
  expect(host.state.players).toHaveLength(1);
  expect(host.you).toBe(host.state.players[0].id);
});

it("reserves host controls and hides both the puzzle and credentials before play", async () => {
  const room = code();
  const host = await connect(room);
  const key = token();
  host.join(true, key, true);
  const message = await host.next("state");
  expect(message).toMatchObject({ admin: true, you: null, state: { code: room, phase: "lobby", players: [] } });
  expect(JSON.stringify(message)).not.toContain(key);
  for (const entry of message.state.board.entries) {
    expect(entry.clue).toBe("");
    expect(entry).not.toHaveProperty("answer");
    expect(entry).not.toHaveProperty("translation");
    expect(entry).not.toHaveProperty("example");
  }
  const other = await connect(code());
  other.join(false, key);
  expect((await other.next("error")).fatal).toBe(true);
  const duplicate = await connect(room);
  duplicate.join(true);
  expect((await duplicate.next("error")).fatal).toBe(true);
  const guest = await connect(room);
  guest.join();
  const first = await guest.next("state");
  expect(first.admin).toBe(false);
  expect(first.state.players[0]).toEqual({
    id: first.you, seat: 0, name: "Guest", online: true, score: 0, selection: null,
  });
  guest.send({ type: "admin", action: "end" });
  expect((await guest.next("error")).fatal).toBeFalsy();
  host.send({ type: "admin", action: "start" });
  expect((await host.next("error")).fatal).toBeFalsy();
  for (let seat = 1; seat <= 3; seat++) {
    const player = await connect(room);
    player.join();
    expect((await player.next("state")).state.players.at(-1)?.seat).toBe(seat);
  }
  const extra = await connect(room);
  extra.join();
  expect((await extra.next("error")).fatal).toBe(true);
  host.send({ type: "admin", action: "start" });
  const game = await host.state(s => s.phase === "playing");
  host.send({ type: "select", id: game.board.entries[0].id });
  expect((await host.next("error")).fatal).toBeFalsy();
});

it("awards a contested word once and restores ownership and host rights after hibernation", async () => {
  const { host, guest, room, guess, state, you } = await start();
  expect(state.board.entries[0].clue).toBeTruthy();
  expect(state.board.entries[0].answer).toBeUndefined();
  expect(state.remainingMs).toBeGreaterThan(599_000);
  guest.send({ type: "select", id: guess.id });
  await host.state(s => s.players[1].selection === guess.id);
  host.send(guess);
  guest.send(guess);
  const solved = await host.state(s => !!s.board.entries[0].owner);
  const entry = solved.board.entries[0];
  expect(entry.answer).toBe(guess.answer.toUpperCase());
  expect(entry.example).toBeUndefined();
  expect(entry.translation).toBeUndefined();
  expect(solved.players.every(p => !p.selection)).toBe(true);
  await (entry.owner === you ? guest : host).next("error");
  await evictDurableObject(env.ROOMS.getByName(room));
  host.send({ type: "admin", action: "pause" });
  const paused = await host.state(s => s.phase === "paused");
  expect(paused.board.entries[0].owner).toBe(entry.owner);
  expect(paused.players.map(p => p.score)).toEqual(paused.players.map(p => p.id === entry.owner ? 1 : 0));
  host.send({ type: "admin", action: "reset" });
  const reset = await host.state(s => s.players.every(p => p.score === 0));
  expect(reset.board.entries[0].owner).toBe(entry.owner);
});

it("enforces the wrong-answer deadline across disconnect and blocks a kicked token", async () => {
  const { room, host, guest, key, guess, guestId } = await start();
  guest.send({ type: "select", id: guess.id });
  guest.send({ ...guess, answer: "wrong!" });
  const { until } = await guest.next("wrong");
  expect(until - Date.now()).toBeGreaterThan(2_000);
  expect(until - Date.now()).toBeLessThanOrEqual(3_000);
  guest.ws.close();
  const offline = await host.state(s => !s.players[1].online);
  expect(offline.players[1].selection).toBeNull();
  const back = await connect(room);
  back.join(false, key);
  expect((await back.next("state")).you).toBe(guestId);
  expect((await back.next("wrong")).until).toBe(until);
  back.send(guess);
  expect((await back.next("wrong")).until).toBe(until);
  host.send({ type: "admin", action: "kick", playerId: guestId! });
  expect((await back.next("error")).fatal).toBe(true);
  await env.PUZZLES.put("boards", JSON.stringify([{ ...boards[0], id: "fresh" }]));
  host.send({ type: "admin", action: "new" });
  await host.state(s => s.phase === "lobby");
  const removed = await connect(room);
  removed.join(false, key);
  expect((await removed.next("error")).fatal).toBe(true);
  const replacement = await connect(room);
  replacement.join();
  expect((await replacement.next("state")).state.players[1].seat).toBe(1);
});

it("freezes, resumes, replaces a round, rejects stale guesses, and finishes via alarm", async () => {
  const { room, host, guest, guess, state } = await start();
  const stub = env.ROOMS.getByName(room);
  const alarm = () => runInDurableObject(stub, (_, ctx) => ctx.storage.getAlarm());
  expect(await alarm()).toBe(state.endsAt);
  host.send({ type: "admin", action: "pause" });
  const paused = await host.state(s => s.phase === "paused");
  expect(await alarm()).toBeNull();
  expect(paused.endsAt).toBe(0);
  guest.send(guess);
  await guest.next("error");
  host.send({ type: "admin", action: "resume" });
  const playing = await host.state(s => s.phase === "playing");
  expect(playing.remainingMs).toBeLessThanOrEqual(paused.remainingMs);
  host.send({ type: "admin", action: "restart" });
  const replay = await host.state(s => s.round === state.round + 1);
  expect(replay.board.id).toBe(state.board.id);
  guest.send(guess);
  await guest.next("error");
  await runInDurableObject(stub, (_, ctx) => {
    ctx.storage.sql.exec("UPDATE room SET data = json_set(data, '$.endsAt', ?)", Date.now() - 100);
  });
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  const finished = await host.state(s => s.phase === "finished");
  expect(finished.remainingMs).toBe(0);
  expect(finished.board.entries.every(e => e.answer && e.example && e.translation && !e.owner)).toBe(true);
  expect(await alarm()).toBeNull();
});

it("closes the scoring window at the deadline even if alarm delivery is delayed", async () => {
  const { room, host, guest, guess } = await start();
  await runInDurableObject(env.ROOMS.getByName(room), (_, ctx) => {
    ctx.storage.sql.exec("UPDATE room SET data = json_set(data, '$.endsAt', ?)", Date.now() - 1);
  });
  guest.send(guess);
  const final = await host.state(s => s.phase === "finished");
  expect(final.players[1].score).toBe(0);
  expect(final.board.entries[0].owner).toBeUndefined();
  expect((await guest.next("error")).fatal).toBeFalsy();
});

it("loads fresh puzzles from KV and reveals solutions only on completion, reveal or end", async () => {
  const { host, state } = await start();
  const entry = boards[0].entries[0];
  await env.PUZZLES.put("boards", JSON.stringify([{ ...boards[0], entries: [entry], id: "custom" }]));
  host.send({ type: "admin", action: "new" });
  const fresh = await host.state(s => s.phase === "lobby");
  expect(fresh.round).toBe(state.round + 1);
  expect(fresh.board.id).toBe("custom");
  host.send({ type: "admin", action: "start" });
  await host.state(s => s.phase === "playing");
  host.send({ type: "guess", id: entry.id, answer: entry.answer, round: fresh.round });
  const solved = await host.state(s => s.phase === "finished");
  expect(solved.board.entries[0]).toMatchObject(entry);
  for (const action of ["end", "reveal"] as const) {
    host.send({ type: "admin", action: "restart" });
    const replay = await host.state(s => s.phase === "playing");
    expect(replay.board.entries[0].answer).toBeUndefined();
    expect(replay.players[0].score).toBe(0);
    host.send({ type: "admin", action });
    const finished = await host.state(s => s.phase === "finished");
    expect(finished.board.entries[0]).toMatchObject(entry);
    expect(finished.board.entries[0].owner).toBeUndefined();
  }
});
