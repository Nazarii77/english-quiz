import type { Board, ClientMessage, Difficulty, Entry, GameState, Player } from "../protocol";

const ROUND_MS = 10 * 60_000;
const PENALTY_MS = 3_000;
const MAX_KICKED = 64;
type PuzzleEntry = Omit<Required<Entry>, "length" | "owner"> & { owner?: string };
export type Puzzle = Omit<Board, "entries"> & { entries: PuzzleEntry[] };
type Member = Omit<Player, "online"> & { digest: string; until: number };
export type Session = { admin: boolean; you: string | null };
export type Room = Omit<GameState, "players" | "board"> & {
  hostDigest: string;
  kicked: string[];
  players: Member[];
  board: Puzzle;
};

export class GameError extends Error {}

export function createRoom(code: string, digest: string, board: Puzzle, difficulty: Difficulty = "advanced"): Room {
  return {
    code, difficulty, hostDigest: digest, board, players: [], kicked: [],
    round: 1, phase: "lobby", endsAt: 0, remainingMs: ROUND_MS,
  };
}

const encoder = new TextEncoder();
function matches(left: string, right: string) {
  return crypto.subtle.timingSafeEqual(encoder.encode(left), encoder.encode(right));
}

export function join(
  room: Room, msg: Extract<ClientMessage, { type: "join" }>, digest: string, creating: boolean,
): Session {
  const admin = matches(room.hostDigest, digest);
  const member = room.players.find(p => matches(p.digest, digest));
  if (member || (admin && !creating)) return { admin, you: member?.id ?? null };
  if (room.kicked.some(key => matches(key, digest))) throw new GameError("You were removed from this room.");
  if (msg.create && !creating) throw new GameError("Room code already in use. Create another room.");
  if (admin && msg.hostOnly) return { admin, you: null };
  if (room.phase !== "lobby") throw new GameError("This game has already started.");
  const seat = [0, 1, 2, 3].find(n => !room.players.some(p => p.seat === n));
  if (seat === undefined) throw new GameError("This room is full.");
  const name = msg.name.trim();
  if (!name || [...name].length > 32 || /\p{Cc}/u.test(name)) throw new GameError("Enter a name of 1–32 characters.");
  const id = crypto.randomUUID();
  room.players.push({ id, name, seat, digest, score: 0, selection: null, until: 0 });
  return { admin, you: id };
}

// Construct a positive list of public fields, never spread stored credentials or solutions.
export function snapshot(room: Room, online: Set<string>, now: number): GameState {
  const { code, round, phase, endsAt, remainingMs, players, board } = room;
  return {
    code, round, phase, endsAt, difficulty: room.difficulty,
    remainingMs: phase === "playing" ? Math.max(0, endsAt - now) : remainingMs,
    players: players.map(({ id, seat, name, selection, score }) => ({
      id, seat, name, online: online.has(id), selection: online.has(id) ? selection : null, score,
    })),
    board: {
      id: board.id, rows: board.rows, cols: board.cols,
      entries: board.entries.map(({ id, number, row, col, direction, answer, clue, translation, example, owner }) => ({
        id, number, row, col, direction, length: answer.length,
        clue: phase === "lobby" ? "" : clue,
        ...(owner ? { owner, answer } : {}),
        ...(phase === "finished" ? { answer, translation, example } : {}),
      })),
    },
  };
}

function freeze(room: Room, phase: "paused" | "finished", now: number) {
  if (room.phase === "playing") room.remainingMs = Math.max(0, room.endsAt - now);
  room.phase = phase;
  room.endsAt = 0;
  for (const player of room.players) player.selection = null;
}

export function expire(room: Room, now: number): boolean {
  if (room.phase !== "playing" || now < room.endsAt) return false;
  freeze(room, "finished", now);
  return true;
}

export function play(
  room: Room, session: Session, msg: Extract<ClientMessage, { type: "guess" | "select" }>, now: number,
) {
  const player = room.players.find(p => p.id === session.you);
  if (!player) throw new GameError("Only players can submit answers.");
  if (room.phase !== "playing") throw new GameError("The game is not active.");
  const entry = room.board.entries.find(e => e.id === msg.id);
  if (!entry || entry.owner) throw new GameError("This word is not available.");
  if (msg.type === "select") {
    player.selection = entry.id;
    return;
  }
  if (room.round !== msg.round) throw new GameError("That round is over.");
  if (now < player.until) return player.until;
  if (msg.answer.trim().toUpperCase() !== entry.answer.toUpperCase()) {
    player.until = now + PENALTY_MS;
    return player.until;
  }
  entry.owner = player.id;
  player.score += 1;
  for (const p of room.players) if (p.selection === entry.id) p.selection = null;
  if (room.board.entries.every(e => e.owner)) freeze(room, "finished", now);
}

export function control(
  room: Room, session: Session, msg: Extract<ClientMessage, { type: "admin" }>,
  online: Set<string>, now: number, fresh?: Puzzle,
) {
  if (!session.admin) throw new GameError("Only the host can do that.");
  switch (msg.action) {
    case "start":
    case "restart":
    case "new": {
      if (msg.action === "start" && room.phase !== "lobby") throw new GameError("The game has already started.");
      if (msg.action !== "new" && online.size < 2) throw new GameError("At least two players must be connected.");
      if (msg.action === "new") {
        if (!fresh) throw new GameError("No other puzzle is available.");
        room.board = fresh;
        room.difficulty = msg.difficulty ?? room.difficulty;
      }
      if (msg.action !== "start" && room.phase !== "lobby") room.round++;
      for (const entry of room.board.entries) delete entry.owner;
      for (const p of room.players) {
        p.score = 0;
        p.selection = null;
        p.until = 0;
      }
      room.phase = msg.action === "new" ? "lobby" : "playing";
      room.remainingMs = ROUND_MS;
      room.endsAt = room.phase === "playing" ? now + ROUND_MS : 0;
      return;
    }
    case "pause":
      if (room.phase !== "playing") throw new GameError("The game is not active.");
      freeze(room, "paused", now);
      return;
    case "resume":
      if (room.phase !== "paused") throw new GameError("The game is not paused.");
      room.phase = "playing";
      room.endsAt = now + room.remainingMs;
      return;
    case "reset":
      for (const p of room.players) p.score = 0;
      return;
    case "kick": {
      const player = room.players.find(p => p.id === msg.playerId);
      if (!player || player.id === session.you) throw new GameError("Choose another player.");
      room.kicked.push(player.digest);
      if (room.kicked.length > MAX_KICKED) room.kicked = room.kicked.slice(-MAX_KICKED);
      room.players = room.players.filter(p => p !== player);
      return player.id;
    }
    case "end":
    case "reveal":
      freeze(room, "finished", now);
      return;
    default:
      throw new GameError("Unknown host action.");
  }
}
