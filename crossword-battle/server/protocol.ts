export type Difficulty = "beginner" | "middle" | "advanced";

export interface Entry {
  id: string;
  number: number;
  row: number;
  col: number;
  direction: "across" | "down";
  length: number;
  clue: string;
  answer?: string;
  owner?: string;
  translation?: string;
  example?: string;
}

export interface Board {
  id: string;
  rows: number;
  cols: number;
  entries: Entry[];
}

export interface Player {
  id: string;
  seat: number;
  name: string;
  online: boolean;
  selection: string | null;
  score: number;
}

export interface GameState {
  code: string;
  difficulty: Difficulty;
  round: number;
  phase: "lobby" | "playing" | "paused" | "finished";
  endsAt: number;
  remainingMs: number;
  players: Player[];
  board: Board;
}

export type ClientMessage =
  | { type: "join"; name: string; token: string; create: boolean; hostOnly: boolean; adminPassword?: string; difficulty?: Difficulty }
  | { type: "select"; id: string }
  | { type: "guess"; id: string; answer: string; round: number }
  | {
      type: "admin";
      action: "start" | "pause" | "resume" | "restart" | "new" | "reset" | "kick" | "reveal" | "end";
      playerId?: string;
      difficulty?: Difficulty;
    };

export type ServerMessage =
  | { type: "state"; state: GameState; you: string | null; admin: boolean }
  | { type: "error"; message: string; fatal?: boolean }
  | { type: "wrong"; until: number };
