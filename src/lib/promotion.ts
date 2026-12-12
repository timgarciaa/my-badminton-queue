import {
  MAX_SKILL,
  MIN_SKILL,
  type Game,
  type Player,
  type Session,
  type Skill,
} from "../types";

/**
 * Rank matches: a set game flagged as a best of 3, the same two teams each
 * game. Winning 2 moves up each winner whose two opponents were both a level
 * above them; if all four players share the same rank (2–7), losing 2 moves
 * the losing team down a level.
 */
export const SERIES_GAMES = 3;
export const WINS_TO_MOVE_UP = 2;

export type SeriesKind = "rankUp" | "sameRank";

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

/** What kind of rank match game this is for the player, or null if it can't change their rank. */
function gameSeriesKind(player: Player, g: Game): SeriesKind | null {
  if (!g.series || !g.skills || !g.winner || !g.endedAt) return null;
  const onA = g.teamA.includes(player.id);
  if (!onA && !g.teamB.includes(player.id)) return null;
  const them = onA ? g.teamB : g.teamA;
  if (
    player.skill < MAX_SKILL &&
    them.every((id) => (g.skills![id] ?? 0) >= player.skill + 1)
  ) {
    return "rankUp";
  }
  const four = [...g.teamA, ...g.teamB];
  if (
    player.skill > MIN_SKILL &&
    four.every((id) => g.skills![id] === player.skill)
  ) {
    return "sameRank";
  }
  return null;
}

/**
 * Best-of-3 rank match games with a result that count toward moving up or
 * dropping (as recorded when the game started), since the player's level last
 * changed, oldest first.
 */
export function seriesGames(player: Player, games: Game[]): Game[] {
  const since = player.skillSince ?? 0;
  return games
    .filter((g) => g.endedAt && g.endedAt > since && gameSeriesKind(player, g))
    .sort((a, b) => a.endedAt! - b.endedAt!);
}

const won = (player: Player, g: Game) =>
  (g.winner === "A") === g.teamA.includes(player.id);

export interface Series {
  /** Games in the series, oldest first. */
  games: Game[];
  wins: number;
  losses: number;
  /** Whether this is a rank-up match (against higher-ranked opponents) or a same-rank match (losers drop). */
  kind?: SeriesKind;
  /** Their partner and the two opponents in this series. */
  partner?: string;
  opponents?: [string, string];
  /** The game that won the series, if they've moved up. */
  movedUp?: Game;
  /** The game that lost a same-rank series, if they've dropped. */
  movedDown?: Game;
}

/**
 * The rank match that changed their level, if one did; otherwise the match
 * still going (empty once a match is decided without changing their rank).
 */
export function series(player: Player, games: Game[]): Series {
  const byId = new Map<string, { kind: SeriesKind; list: Game[] }>();
  let latest: string | undefined;
  for (const g of seriesGames(player, games)) {
    const kind = gameSeriesKind(player, g)!;
    const prev = byId.get(g.series!);
    const list = [...(prev?.list ?? []), g];
    byId.set(g.series!, { kind, list });
    latest = g.series;
    const wins = list.filter((x) => won(player, x)).length;
    const losses = list.length - wins;
    if (kind === "rankUp" && wins >= WINS_TO_MOVE_UP)
      return summary(player, list, kind, g);
    if (kind === "sameRank" && losses >= WINS_TO_MOVE_UP)
      return summary(player, list, kind, undefined, g);
  }
  const entry = latest ? byId.get(latest) : undefined;
  if (!entry) return summary(player, []);
  const wins = entry.list.filter((x) => won(player, x)).length;
  const losses = entry.list.length - wins;
  const over =
    entry.kind === "rankUp"
      ? losses >= WINS_TO_MOVE_UP
      : wins >= WINS_TO_MOVE_UP;
  return over
    ? summary(player, [])
    : summary(player, entry.list, entry.kind);
}

function summary(
  player: Player,
  list: Game[],
  kind?: SeriesKind,
  movedUp?: Game,
  movedDown?: Game,
): Series {
  const wins = list.filter((x) => won(player, x)).length;
  const first = list[0];
  const onA = first?.teamA.includes(player.id);
  return {
    games: list,
    wins,
    losses: list.length - wins,
    ...(first && {
      kind,
      partner: (onA ? first.teamA : first.teamB).find((id) => id !== player.id),
      opponents: onA ? first.teamB : first.teamA,
    }),
    movedUp,
    movedDown,
  };
}

/** Results so far in their current series ("W"/"L"), or null at the top level when not in a same-rank series. */
export function progress(player: Player, games: Game[]): ("W" | "L")[] | null {
  const current = series(player, games);
  if (player.skill >= MAX_SKILL && current.games.length === 0) return null;
  return current.games.map((g) => (won(player, g) ? "W" : "L"));
}

/** Set games in their current series (for marking them in the games list). */
export function seriesIds(player: Player, games: Game[]): Set<string> {
  return new Set(series(player, games).games.map((g) => g.id));
}

/**
 * Moves up everyone who won a rank-up best of 3 and moves down everyone who
 * lost a same-rank best of 3, counting from just after each deciding game.
 * Unchanged players keep the same object, so nothing changes when no one moves.
 */
export function applyPromotions(
  players: Player[],
  sessions: Session[],
): Player[] {
  const games = sessions.flatMap((s) => s.games);
  let changed = false;
  const out = players.map((p) => {
    let next = p;
    while (true) {
      const { movedUp, movedDown } = series(next, games);
      if (movedUp && next.skill < MAX_SKILL) {
        next = {
          ...next,
          skill: (next.skill + 1) as Skill,
          skillSince: movedUp.endedAt,
        };
      } else if (movedDown && next.skill > MIN_SKILL) {
        next = {
          ...next,
          skill: (next.skill - 1) as Skill,
          skillSince: movedDown.endedAt,
        };
      } else {
        break;
      }
    }
    if (next !== p) changed = true;
    return next;
  });
  return changed ? out : players;
}
