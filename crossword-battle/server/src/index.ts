import { DurableObject } from "cloudflare:workers";
import advanced from "../../puzzles/boards.json";
import beginner from "../../puzzles/beginner.json";
import middle from "../../puzzles/middle.json";
import type { ClientMessage, Difficulty, ServerMessage } from "../protocol";
import {
  control, createRoom, expire, GameError, join, play, snapshot,
  type Puzzle, type Room, type Session,
} from "./game";

export default {
  async fetch(request: Request, env) {
    const code = /^\/ws\/([A-Z0-9]{6})$/.exec(new URL(request.url).pathname)?.[1];
    if (!code) return new Response("Room not found", { status: 404 });
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    const site = request.headers.get("Sec-Fetch-Site");
    const origin = request.headers.get("Origin");
    const trusted = env.FRONTEND_ORIGIN && origin === env.FRONTEND_ORIGIN;
    if (site && site !== "same-origin" && site !== "none" && !trusted) {
      return new Response("Forbidden", { status: 403 });
    }
    // Limit new connections across room codes, before allocating any room state.
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip && !(await env.ROOM_CONNECTIONS.limit({ key: ip })).success) {
      return new Response("Too many connections", { status: 429 });
    }
    return env.ROOMS.getByName(code).fetch(request);
  },
} satisfies ExportedHandler<Env>;

function parse(raw: string | ArrayBuffer): ClientMessage {
  if (typeof raw !== "string" || raw.length > 2048) throw new GameError("Expected a short JSON message.");
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    throw new GameError("Invalid JSON.");
  }
  if (msg?.difficulty !== undefined && !["beginner", "middle", "advanced"].includes(msg.difficulty)) {
    throw new GameError("Choose Beginner, Middle or Advanced.");
  }
  switch (msg?.type) {
    case "join":
      if (typeof msg.name === "string" && typeof msg.create === "boolean" && typeof msg.hostOnly === "boolean" &&
          typeof msg.token === "string" && /^[0-9a-f]{32,128}$/i.test(msg.token)) return msg;
      break;
    case "admin":
      if (typeof msg.action === "string") return msg;
      break;
    case "guess":
      if (typeof msg.id === "string" && typeof msg.answer === "string" && Number.isSafeInteger(msg.round)) return msg;
      break;
    case "select":
      if (typeof msg.id === "string") return msg;
  }
  throw new GameError("Invalid message.");
}

const bundled = { beginner, middle, advanced };
async function puzzle(kv: KVNamespace, difficulty: Difficulty = "advanced", previous?: string): Promise<Puzzle> {
  const key = difficulty === "advanced" ? "boards" : `boards-${difficulty}`;
  const catalog = await kv.get<Puzzle[]>(key, "json") ?? bundled[difficulty] as Puzzle[];
  const choices = catalog.filter(board => board.id !== previous);
  if (!choices.length) throw new GameError("No other puzzle is available.");
  const index = crypto.getRandomValues(new Uint32Array(1))[0] % choices.length;
  return structuredClone(choices[index]);
}

async function verifyHost(candidate: unknown, secret: string | undefined) {
  if (!secret || typeof candidate !== "string" || !candidate) return false;
  const digest = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [submitted, expected] = await Promise.all([digest(candidate), digest(secret)]);
  return crypto.subtle.timingSafeEqual(submitted, expected);
}

function send(ws: WebSocket, message: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function reject(ws: WebSocket, message: string) {
  send(ws, { type: "error", message, fatal: true });
  ws.close(4001, "Session closed");
}

const JOIN_TIMEOUT = 15_000;
const MAX_CONNECTIONS = 24;
const MESSAGE_BURST = 24;
const MESSAGES_PER_SECOND = 10;
type Connection = {
  code: string;
  connectedAt: number;
  joining?: boolean;
  session?: Session;
  credits: number;
  updatedAt: number;
};
const connection = (ws: WebSocket): Connection => ws.deserializeAttachment();

export class GameRoom extends DurableObject<Env> {
  private attempts: number[] = [];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
  }

  async fetch(request: Request): Promise<Response> {
    const now = Date.now();
    this.attempts = this.attempts.filter(t => t > now - 5_000);
    if (this.attempts.length >= MAX_CONNECTIONS || this.ctx.getWebSockets().length >= MAX_CONNECTIONS) {
      return new Response("Too many connections", { status: 429, headers: { "Retry-After": "5" } });
    }
    this.attempts.push(now);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const code = new URL(request.url).pathname.slice(-6);
    server.serializeAttachment({ code, connectedAt: now, credits: MESSAGE_BURST, updatedAt: now } satisfies Connection);
    this.schedule(this.read());
    return new Response(null, { status: 101, webSocket: client });
  }

  private read(): Room | undefined {
    const row = this.ctx.storage.sql.exec<{ data: string }>("SELECT data FROM room WHERE id = 1").toArray()[0];
    // Rooms created before difficulty selection always used the advanced pack.
    return row && { difficulty: "advanced", ...JSON.parse(row.data) };
  }

  // One synchronous SQLite write commits ownership, points and timing together.
  // Never await between reading a room and persisting its transition.
  private save(room: Room) {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO room VALUES (1, ?)", JSON.stringify(room));
  }

  private active() {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN);
  }

  private online() {
    return new Set(this.active().map(ws => connection(ws).session?.you).filter((id): id is string => !!id));
  }

  private broadcast(room: Room) {
    const state = snapshot(room, this.online(), Date.now());
    for (const ws of this.active()) {
      const session = connection(ws).session;
      if (session) send(ws, { type: "state", state, ...session });
    }
  }

  // One alarm covers both incomplete handshakes and the game deadline.
  private schedule(room?: Room) {
    let next = room?.endsAt || Infinity;
    for (const ws of this.active()) {
      const pending = connection(ws);
      if (!pending.session) next = Math.min(next, pending.connectedAt + JOIN_TIMEOUT);
    }
    this.ctx.waitUntil(Number.isFinite(next) ? this.ctx.storage.setAlarm(next) : this.ctx.storage.deleteAlarm());
  }

  private checkDeadline(room: Room, now: number) {
    if (expire(room, now)) {
      this.save(room);
      this.broadcast(room);
      this.schedule(room);
    }
  }

  alarm() {
    const now = Date.now();
    for (const ws of this.active()) {
      const pending = connection(ws);
      if (!pending.session && pending.connectedAt + JOIN_TIMEOUT <= now) reject(ws, "Join timed out.");
    }
    const room = this.read();
    if (room) this.checkDeadline(room, now);
    this.schedule(room);
  }

  private async admit(ws: WebSocket, msg: Extract<ClientMessage, { type: "join" }>, client: Connection) {
    if (client.joining) throw new GameError("Already joining.");
    ws.serializeAttachment({ ...client, joining: true });
    if (msg.create && !await verifyHost(msg.adminPassword, this.env.ADMIN_PASSWORD)) {
      throw new GameError("Incorrect admin password. Only the host can create a room.");
    }
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msg.token));
    const digest = btoa(String.fromCharCode(...new Uint8Array(hash)));
    const board = msg.create && !this.read() ? await puzzle(this.env.PUZZLES, msg.difficulty) : undefined;
    if (ws.readyState !== WebSocket.OPEN) return;
    // KV may have yielded to a competing creator. Only the first commit owns the room.
    const existing = this.read();
    if (!existing && !board) throw new GameError("Room not found. Check the code.");
    const room = existing ?? createRoom(client.code, digest, board!, msg.difficulty);
    this.checkDeadline(room, Date.now());
    const session = join(room, msg, digest, !existing);
    this.save(room);
    // Keep a second tab, but replace older connections instead of blocking a reconnect.
    const previous = this.active().filter(peer => connection(peer).session?.you === session.you)
      .sort((a, b) => connection(b).connectedAt - connection(a).connectedAt);
    for (const peer of previous.slice(1)) reject(peer, "Signed in on another connection.");
    ws.serializeAttachment({ ...client, session });
    this.schedule(room);
    this.broadcast(room);
    const player = room.players.find(p => p.id === session.you);
    if (player && player.until > Date.now()) send(ws, { type: "wrong", until: player.until });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (ws.readyState !== WebSocket.OPEN) return;
    const client = connection(ws);
    // Persist the per-socket token bucket across hibernation; count malformed frames too.
    const receivedAt = Date.now();
    const refill = (receivedAt - client.updatedAt) * MESSAGES_PER_SECOND / 1000;
    client.credits = Math.min(MESSAGE_BURST, client.credits + refill) - 1;
    if (client.credits < 0) return reject(ws, "Too many messages. Please reconnect.");
    client.updatedAt = receivedAt;
    ws.serializeAttachment(client);
    const session = client.session;
    try {
      const msg = parse(raw);
      if (!session) {
        if (msg.type !== "join") throw new GameError("Join a room first.");
        return await this.admit(ws, msg, client);
      }
      if (msg.type === "join") throw new GameError("Already joined.");
      let room = this.read()!;
      let fresh: Puzzle | undefined;
      if (msg.type === "admin" && msg.action === "new" && session.admin) {
        const { round, board, phase } = room;
        fresh = await puzzle(this.env.PUZZLES, msg.difficulty ?? room.difficulty, board.id);
        room = this.read()!;
        if (room.round !== round || room.phase !== phase || room.board.id !== board.id || ws.readyState !== WebSocket.OPEN) {
          throw new GameError("The round changed. Please choose the difficulty again.");
        }
      }
      const now = Date.now();
      this.checkDeadline(room, now);
      const deadline = room.endsAt;
      if (msg.type === "admin") {
        const kicked = control(room, session, msg, this.online(), now, fresh);
        this.save(room);
        if (kicked) {
          for (const peer of this.active()) {
            if (connection(peer).session?.you === kicked) reject(peer, "You were removed from this room.");
          }
        }
      } else {
        const until = play(room, session, msg, now);
        this.save(room);
        if (until) return send(ws, { type: "wrong", until });
      }
      if (deadline !== room.endsAt) this.schedule(room);
      this.broadcast(room);
    } catch (error) {
      if (!(error instanceof GameError)) console.error({ message: "Room update failed", code: client.code });
      const message = error instanceof GameError ? error.message : "Room update failed. Try again.";
      if (!session) reject(ws, message);
      else send(ws, { type: "error", message });
    }
  }

  webSocketClose(ws: WebSocket) {
    ws.close();
    const room = this.read();
    if (!room) return;
    const online = this.online();
    for (const player of room.players) {
      if (!online.has(player.id)) player.selection = null;
    }
    expire(room, Date.now());
    this.save(room);
    this.schedule(room);
    this.broadcast(room);
  }

  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}
