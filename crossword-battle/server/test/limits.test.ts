import { env, exports } from "cloudflare:workers";
import { afterEach, expect, it } from "vitest";
import type { ServerMessage } from "../protocol";
import worker from "../src";
import { control, createRoom, join } from "../src/game";

const roomUrl = () => `https://game.example/ws/${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
const sockets: WebSocket[] = [];
const upgrade = { Upgrade: "websocket" };
const message = {
  type: "join", name: "Player", token: "ab".repeat(32), create: true, hostOnly: false,
} as const;

afterEach(() => {
  for (const ws of sockets.splice(0)) ws.close();
});

function accept(response: Response) {
  expect(response.status).toBe(101);
  const socket = response.webSocket!;
  sockets.push(socket);
  socket.accept();
  return socket;
}

function next(ws: WebSocket, type: ServerMessage["type"]) {
  return new Promise<ServerMessage>(resolve => {
    function receive(event: MessageEvent) {
      const msg = JSON.parse(event.data as string);
      if (msg.type !== type) return;
      ws.removeEventListener("message", receive);
      resolve(msg);
    }
    ws.addEventListener("message", receive);
  });
}

it("allows only the configured exact cross-site origin and keeps local proxy access", async () => {
  const site = "https://crossword-test.netlify.app";
  const request = (origin: string, fetchSite = "cross-site") => new Request(roomUrl(), {
    headers: { ...upgrade, Origin: origin, "Sec-Fetch-Site": fetchSite },
  });
  expect((await worker.fetch(request(site), { ...env, FRONTEND_ORIGIN: "" })).status).toBe(403);
  for (const origin of [site + ".example", site + "/", site + ":444", site.replace("https", "http"), "null"]) {
    expect((await exports.default.fetch(request(origin))).status).toBe(403);
  }
  accept(await exports.default.fetch(request("http://localhost:5173", "same-origin")));
  const allowed = accept(await exports.default.fetch(request(site)));
  const result = next(allowed, "error");
  allowed.send(JSON.stringify({ type: "admin", action: "new" }));
  expect(await result).toMatchObject({ fatal: true });
});

it("limits repeated reconnects to two active sockets per identity and caps frame bursts", async () => {
  const url = roomUrl();
  async function reconnect() {
    const ws = accept(await exports.default.fetch(url, { headers: upgrade }));
    const state = next(ws, "state");
    ws.send(JSON.stringify({ ...message, adminPassword: env.ADMIN_PASSWORD }));
    expect(await state).toMatchObject({ admin: true });
    return ws;
  }
  const first = await reconnect();
  const second = await reconnect();
  const replaced = next(first, "error");
  const third = await reconnect();
  expect(await replaced).toMatchObject({ fatal: true });
  expect(second.readyState).toBe(WebSocket.OPEN);
  const closed = new Promise<CloseEvent>(resolve => third.addEventListener("close", resolve));
  for (let i = 0; i < 40; i++) third.send("invalid");
  expect((await closed).code).toBe(4001);
});

it("throttles room-wide handshake churn even when connections close immediately", async () => {
  const url = roomUrl();
  for (let i = 0; i < 24; i++) accept(await exports.default.fetch(url, { headers: upgrade })).close();
  const denied = await exports.default.fetch(url, { headers: upgrade });
  expect(denied.status).toBe(429);
  expect(denied.headers.get("Retry-After")).toBe("5");
  accept(await exports.default.fetch(roomUrl(), { headers: upgrade }));
});

it("bounds the room's list of removed credentials and keeps the latest kick", () => {
  const room = createRoom("ABC123", "0".repeat(44), { id: "test", rows: 1, cols: 1, entries: [] });
  for (let i = 1; i <= 70; i++) {
    const guest = join(room, { ...message, create: false }, String(i).padStart(44, "0"), false);
    control(room, { admin: true, you: null }, { type: "admin", action: "kick", playerId: guest.you! }, new Set(), 0);
  }
  expect(room.players).toHaveLength(0);
  expect(room.kicked).toHaveLength(64);
  expect(() => join(room, { ...message, create: false }, "70".padStart(44, "0"), false)).toThrow(/removed/);
});
