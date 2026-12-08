import type { Game, Session } from "../types";
import { playedGames } from "./stats";

/**
 * Ranked games: set games (four players who asked to play each other) not
 * marked practice. MMR moves only in these; every game earns XP.
 */
export const isRanked = (g: Game) => !!g.set && !g.practice;

/** Everyone starts here. */
export const START_MMR = 2000;
export const WIN_MMR = 25;
export const LOSS_MMR = -20;

/** Experience for each finished game: more for a win, but every game counts. */
export const WIN_XP = 30;
export const LOSS_XP = 15;
/** No winner recorded (e.g. out of hours). */
export const NO_RESULT_XP = 20;

/** Experience to go from `level` to the next one: 100, 200, 300... */
export const xpForNext = (level: number) => level * 100;

export interface Rating {
  mmr: number;
  xp: number;
  /** Ranked games finished with a result. */
  ranked: number;
  /** MMR change in their last ranked game. */
  last: number;
  /** MMR change on the date of their latest ranked game. */
  lastDay: number;
  /** Date (YYYY-MM-DD) of their latest ranked game. */
  day?: string;
}

export interface Level {
  level: number;
  /** Experience into this level. */
  into: number;
  /** Experience this level takes. */
  need: number;
}

/** Level from total experience; level 1 at 0 XP. */
export function levelOf(xp: number): Level {
  let level = 1;
  let left = xp;
  while (left >= xpForNext(level)) left -= xpForNext(level++);
  return { level, into: left, need: xpForNext(level) };
}

/**
 * Every player's MMR (ranked games) and experience (every game), replaying all finished games oldest
 * first. Always worked out from the whole history, so it is the same
 * whichever sessions the stats show, and fixing a result fixes the rating.
 */
export function ratings(sessions: Session[]): Map<string, Rating> {
  const dates = new Map<string, string>();
  for (const s of sessions) for (const g of s.games) dates.set(g.id, s.date);
  return ratingsOf(playedGames(sessions), (g) => dates.get(g.id));
}

export function ratingsOf(
  games: Game[],
  date: (g: Game) => string | undefined = () => undefined,
): Map<string, Rating> {
  const out = new Map<string, Rating>();
  for (const g of games) {
    if (!g.endedAt) continue;
    const day = date(g);
    for (const team of ["A", "B"] as const) {
      for (const id of team === "A" ? g.teamA : g.teamB) {
        let r = out.get(id);
        if (!r) out.set(id, (r = newRating()));
        r.xp += !g.winner ? NO_RESULT_XP : g.winner === team ? WIN_XP : LOSS_XP;
        if (!g.winner || !isRanked(g)) continue;
        const change = g.winner === team ? WIN_MMR : LOSS_MMR;
        if (day !== r.day) r.lastDay = 0;
        r.day = day;
        r.mmr += change;
        r.lastDay += change;
        r.last = change;
        r.ranked++;
      }
    }
  }
  return out;
}

/** A player who hasn't finished a game yet. */
export const newRating = (): Rating => ({
  mmr: START_MMR,
  xp: 0,
  ranked: 0,
  last: 0,
  lastDay: 0,
});
