import {
  MAX_SKILL,
  type Game,
  type Player,
  type Session,
  type Skill,
} from "../types";

/**
 * Moving up is a rank-up match: a set game flagged as a best of 3, the same
 * two teams each game. Winning 2 moves up each winner whose two opponents were
 * both a level above them; losing 2 ends it.
 */
export const SERIES_GAMES = 3;
export const WINS_TO_MOVE_UP = 2;

/** Wins so far in a rank-up match: [team A, team B]. */
export function seriesScore(games: Game[], seriesId: string): [number, number] {
  const played = games.filter((g) => g.series === seriesId && g.winner);
  const a = played.filter((g) => g.winner === "A").length;
  return [a, played.length - a];
}

/** Whether a team has won 2 of a rank-up match's games. */
export function seriesDecided(games: Game[], seriesId: string): boolean {
  const played = games.filter((g) => g.series === seriesId && g.winner);
  const a = played.filter((g) => g.winner === "A").length;
  // Teams keep their sides: the set game's team A is always team A.
  return a >= WINS_TO_MOVE_UP || played.length - a >= WINS_TO_MOVE_UP;
}

/** Each player's skill level, to record on a set game when it starts. */
export function skillSnapshot(
  ids: string[],
  players: Player[],
): Record<string, Skill> {
  const out: Record<string, Skill> = {};
  for (const id of ids) {
    const p = players.find((x) => x.id === id);
    if (p) out[id] = p.skill;
  }
  return out;
}

/**
 * Rank-up match games with a result where both opponents were at least a
 * level above the player (as recorded when the game started), since their
 * level last changed, oldest first.
 */
export function seriesGames(player: Player, games: Game[]): Game[] {
  const since = player.skillSince ?? 0;
  const target = player.skill + 1;
  return games
    .filter((g) => {
      if (!g.series || !g.skills || !g.winner || !g.endedAt) return false;
      if (g.endedAt <= since) return false;
      const onA = g.teamA.includes(player.id);
      if (!onA && !g.teamB.includes(player.id)) return false;
      const them = onA ? g.teamB : g.teamA;
      return them.every((id) => (g.skills![id] ?? 0) >= target);
    })
    .sort((a, b) => a.endedAt! - b.endedAt!);
}

const won = (player: Player, g: Game) =>
  (g.winner === "A") === g.teamA.includes(player.id);

export interface Series {
  /** Games in the series, oldest first. */
  games: Game[];
  wins: number;
  losses: number;
  /** Their partner and the two opponents in this series. */
  partner?: string;
  opponents?: [string, string];
  /** The game that won the series, if they've won one. */
  movedUp?: Game;
}

/**
 * The rank-up match that moved them up, if they've won one; otherwise the one
 * still going (null once a match is lost: it's over).
 */
export function series(player: Player, games: Game[]): Series {
  const byId = new Map<string, Game[]>();
  let latest: string | undefined;
  for (const g of seriesGames(player, games)) {
    const list = [...(byId.get(g.series!) ?? []), g];
    byId.set(g.series!, list);
    latest = g.series;
    if (list.filter((x) => won(player, x)).length >= WINS_TO_MOVE_UP)
      return summary(player, list, g);
  }
  const list = latest ? byId.get(latest)! : [];
  const lost = list.length - list.filter((x) => won(player, x)).length;
  return summary(player, lost >= WINS_TO_MOVE_UP ? [] : list);
}

function summary(player: Player, list: Game[], movedUp?: Game): Series {
  const wins = list.filter((x) => won(player, x)).length;
  const first = list[0];
  const onA = first?.teamA.includes(player.id);
  return {
    games: list,
    wins,
    losses: list.length - wins,
    ...(first && {
      partner: (onA ? first.teamA : first.teamB).find((id) => id !== player.id),
      opponents: onA ? first.teamB : first.teamA,
    }),
    movedUp,
  };
}

/** Results so far in their current series ("W"/"L"), or null at the top level. */
export function progress(player: Player, games: Game[]): ("W" | "L")[] | null {
  if (player.skill >= MAX_SKILL) return null;
  return series(player, games).games.map((g) => (won(player, g) ? "W" : "L"));
}

/** Set games in their current series (for marking them in the games list). */
export function seriesIds(player: Player, games: Game[]): Set<string> {
  if (player.skill >= MAX_SKILL) return new Set();
  return new Set(series(player, games).games.map((g) => g.id));
}

/**
 * Moves up everyone who won a best of 3, a level per series won, counting
 * from just after the game that won it. Unchanged players keep the same
 * object, so nothing changes when no one moves up.
 */
export function applyPromotions(
  players: Player[],
  sessions: Session[],
): Player[] {
  const games = sessions.flatMap((s) => s.games);
  let changed = false;
  const out = players.map((p) => {
    let next = p;
    while (next.skill < MAX_SKILL) {
      const { movedUp } = series(next, games);
      if (!movedUp) break;
      next = {
        ...next,
        skill: (next.skill + 1) as Skill,
        skillSince: movedUp.endedAt,
      };
    }
    if (next !== p) changed = true;
    return next;
  });
  return changed ? out : players;
}
