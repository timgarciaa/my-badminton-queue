import { useMemo, useState, type ReactNode } from "react";
import {
  bestRecord,
  checkinPlaces,
  checkinStandings,
  emptyRecord,
  finishedGames,
  form,
  gameTime,
  longDate,
  mateRecords,
  ordinal,
  places,
  playedGames,
  playerRecords,
  standings,
  streaks,
  winRate,
  worstRecord,
  type MateRecord,
  type PlayerRecord,
} from "../lib/stats";
import {
  progress,
  SERIES_GAMES,
  series,
  seriesIds,
  type SeriesKind,
} from "../lib/promotion";
import {
  isRanked,
  levelOf,
  LOSS_MMR,
  newRating,
  ratings,
  START_MMR,
  WIN_MMR,
  type Rating,
} from "../lib/rating";
import { useRoster, type PublicPlayer } from "../lib/roster";
import {
  SKILL_LABELS,
  type Game,
  type Player,
  type Session,
  type Skill,
} from "../types";
import { EmptyState, PlayerTags, SkillBadge } from "./ui";

/** A player's skill level: the public page has it only once the server sends it. */
const skillOf = (p: Player | PublicPlayer): Skill | undefined =>
  "skill" in p ? p.skill : undefined;

const pct = (r: PlayerRecord) => {
  const rate = winRate(r);
  return rate === null ? "–" : `${Math.round(rate * 100)}%`;
};
const record = (r: PlayerRecord) => `${r.wins}–${r.losses}`;
const games = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/**
 * One player at a time: pick them from the list (ranked as in the standings)
 * to see their record, form, partners, opponents and games.
 */
export function PlayerStats({
  sessions,
  allSessions,
  scope,
  showDate,
  chosen,
  onChoose,
}: {
  sessions: Session[];
  /** Every session, for rank and moving up (always all time). */
  allSessions: Session[];
  /** e.g. "All time", shown on the profile. */
  scope: string;
  /** Show which session a game was in (more than one session). */
  showDate: boolean;
  chosen: string | null;
  onChoose: (id: string) => void;
}) {
  const players = useRoster();
  const [query, setQuery] = useState("");
  const rated = useMemo(() => ratings(allSessions), [allSessions]);
  const allGames = useMemo(
    () => allSessions.flatMap((s) => s.games),
    [allSessions],
  );
  const ranked = standings(playedGames(sessions)).filter((s) =>
    players.has(s.id),
  );
  const place = places(ranked);
  if (!ranked.length)
    return <EmptyState>No one has finished a game here yet.</EmptyState>;

  const i = Math.max(
    0,
    ranked.findIndex((r) => r.id === chosen),
  );
  const q = query.trim().toLowerCase();
  const shown = ranked
    .map((r, n) => ({ ...r, place: place[n], player: players.get(r.id)! }))
    .filter((r) => !q || r.player.name.toLowerCase().includes(q));

  return (
    <div className="space-y-4 px-4 pb-6 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[15rem_1fr] lg:gap-5 lg:space-y-0 lg:px-5 lg:pb-5">
      {/* Phones: a list to pick from instead of the side panel. */}
      <select
        className="d-select w-full font-semibold lg:hidden"
        aria-label="Player"
        value={ranked[i].id}
        onChange={(e) => onChoose(e.target.value)}
      >
        {ranked.map((r, n) => (
          <option key={r.id} value={r.id}>
            {ordinal(place[n])} · {players.get(r.id)!.name}
            {skillOf(players.get(r.id)!) &&
              ` · Rank ${skillOf(players.get(r.id)!)}`}
          </option>
        ))}
      </select>
      <aside className="hidden min-h-0 flex-col overflow-hidden rounded-2xl bg-base-100 shadow-sm ring-1 ring-slate-200 lg:flex">
        <div className="border-b border-slate-100 p-2">
          <input
            className="field h-11"
            type="search"
            placeholder={`Find a player (${ranked.length})`}
            aria-label="Find a player"
            autoCorrect="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {shown.map((r) => (
            <li key={r.id}>
              <button
                className={`flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left ${
                  r.id === ranked[i].id
                    ? "bg-teal-600 text-white"
                    : "hover:bg-slate-50"
                }`}
                aria-current={r.id === ranked[i].id}
                onClick={() => onChoose(r.id)}
              >
                <span
                  className={`w-9 shrink-0 text-center text-xs font-bold ${r.id === ranked[i].id ? "text-teal-100" : "text-slate-400"}`}
                >
                  {ordinal(r.place)}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {r.player.name}
                </span>
                {skillOf(r.player) && <SkillBadge skill={skillOf(r.player)!} />}
              </button>
            </li>
          ))}
          {shown.length === 0 && (
            <li className="p-3 text-sm text-slate-500">
              No one called “{query.trim()}”.
            </li>
          )}
        </ul>
      </aside>
      {/* Scrolls on its own beside the list; the margin keeps the cards' shadows from being cut off. */}
      <div className="lg:-mx-3 lg:min-h-0 lg:overflow-y-auto lg:px-3 lg:pb-2">
        <Profile
          key={ranked[i].id}
          player={players.get(ranked[i].id)!}
          place={place[i]}
          of={ranked.length}
          rating={rated.get(ranked[i].id) ?? newRating()}
          allGames={allGames}
          sessions={sessions}
          scope={scope}
          showDate={showDate}
          onChoose={onChoose}
        />
      </div>
    </div>
  );
}

function Profile({
  player,
  place,
  of,
  rating,
  allGames,
  sessions,
  scope,
  showDate,
  onChoose,
}: {
  player: Player | PublicPlayer;
  place: number;
  of: number;
  rating: Rating;
  /** Every game, for wins toward the next level. */
  allGames: Game[];
  sessions: Session[];
  scope: string;
  showDate: boolean;
  onChoose: (id: string) => void;
}) {
  const players = useRoster();
  const id = player.id;
  const name = (other: string) => players.get(other)?.name ?? "Removed player";
  const played = playedGames(sessions);
  const mine = finishedGames(sessions).filter(
    (g) => g.teamA.includes(id) || g.teamB.includes(id),
  );
  const rec = playerRecords(played).get(id) ?? emptyRecord();
  const run = streaks(played).get(id) ?? { wins: 0, losses: 0, current: 0 };
  const recent = form(played, id);
  const partners = mateRecords(played, id, "partner");
  const opponents = mateRecords(played, id, "opponent");
  const courtMinutes = Math.round(
    mine.reduce((n, g) => n + (g.endedAt! - g.startedAt), 0) / 60_000,
  );
  const attended = sessions.filter((s) =>
    s.attendees.some((a) => a.playerId === id),
  ).length;
  const arrivals = checkinStandings(sessions);
  const arrivalPlaces = checkinPlaces(arrivals);
  const a = arrivals.findIndex((r) => r.id === id);
  const arrival = arrivals[a];

  const bestPartner = bestRecord(partners);
  const toughest = worstRecord(opponents);
  const easiest = bestRecord(opponents);
  const goTo = partners[0];
  const ranked = mine.filter(isRanked);
  const skill = skillOf(player);
  const me = skill ? { ...(player as Player), skill } : undefined;
  const counted = me ? seriesIds(me, allGames) : new Set<string>();
  const current = me ? series(me, allGames) : undefined;
  const seriesNote =
    current?.opponents &&
    (current.kind === "sameRank"
      ? `Best of 3 (rank ${skill}): with ${name(current.partner!)} vs ${current.opponents.map(name).join(" & ")} · ${current.wins}–${current.losses} · losing team drops to rank ${skill! - 1}`
      : `Best of 3 to rank ${skill! + 1}: with ${name(current.partner!)} vs ${current.opponents.map(name).join(" & ")} · ${current.wins}–${current.losses}`);
  const practice = mine.filter((g) => !isRanked(g));

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl bg-linear-to-br from-teal-800 via-teal-600 to-emerald-500 p-5 text-white shadow-lg sm:p-6">
        {/* Decoration: rings like a court's centre circle. */}
        <span
          aria-hidden
          className="absolute -top-16 -right-10 h-64 w-64 rounded-full border-28 border-white/10"
        />
        <span
          aria-hidden
          className="absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-white/5"
        />
        <div className="relative flex items-center gap-5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold tracking-wide text-teal-100 uppercase">
              {scope}
            </div>
            <h3 className="truncate text-3xl font-black tracking-tight sm:text-4xl">
              {player.name}
            </h3>
            {"active" in player && (
              <div className="mt-1.5 flex items-center gap-2 text-sm font-semibold text-teal-50">
                <PlayerTags player={player} />
                {SKILL_LABELS[player.skill]}
              </div>
            )}
            <div className="mt-4 text-xs font-bold tracking-wide text-teal-100 uppercase">
              Form{" "}
              {recent.length > 0 && (
                <span className="font-semibold normal-case">
                  · last {recent.length}, newest on the right
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {recent.length === 0 && (
                <span className="text-sm text-teal-50">No results yet</span>
              )}
              {recent.map((r, n) => (
                <span
                  key={n}
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black shadow ${
                    r === "W"
                      ? "bg-white text-emerald-700"
                      : "bg-slate-400/60 text-white"
                  }`}
                >
                  {r}
                </span>
              ))}
            </div>
          </div>
          {skill && (
            <RankRing
              skill={skill}
              results={progress({ ...(player as Player), skill }, allGames)}
              seriesKind={current?.kind}
            />
          )}
        </div>
        <RatingBar rating={rating} />
        <div className="relative mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <HeroTile label="Place" value={ordinal(place)} detail={`of ${of}`} />
          <HeroTile
            label="Record"
            value={record(rec)}
            detail={
              rec.played > rec.wins + rec.losses
                ? `${pct(rec)} won · ${rec.played - rec.wins - rec.losses} no result`
                : `${pct(rec)} won`
            }
          />
          <HeroTile
            label="Games"
            value={rec.played}
            detail={`in ${attended} ${attended === 1 ? "session" : "sessions"}`}
          />
          <HeroTile
            label="On court"
            value={
              courtMinutes >= 60
                ? `${Math.floor(courtMinutes / 60)}h ${courtMinutes % 60}m`
                : `${courtMinutes}m`
            }
            detail="playing time"
          />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile
          label="Best run"
          value={run.wins ? `W${run.wins}` : "–"}
          tone="text-emerald-700"
          detail="wins in a row"
        />
        <Tile
          label="Worst run"
          value={run.losses ? `L${run.losses}` : "–"}
          tone="text-rose-600"
          detail="losses in a row"
        />
        <Tile
          label="Now"
          value={
            run.current > 0
              ? `W${run.current}`
              : run.current < 0
                ? `L${-run.current}`
                : "–"
          }
          tone={
            run.current > 0
              ? "text-emerald-700"
              : run.current < 0
                ? "text-rose-600"
                : ""
          }
          detail={
            run.current > 0
              ? "on a winning run"
              : run.current < 0
                ? "looking for a win"
                : "no results yet"
          }
        />
        <Tile
          label="Check-in"
          value={
            arrival
              ? arrival.at !== undefined
                ? clock(arrival.at)
                : ordinal(arrivalPlaces[a])
              : "–"
          }
          tone="text-indigo-700"
          detail={
            !arrival
              ? "needs two players checked in"
              : arrival.at !== undefined
                ? Math.round(arrival.after)
                  ? `${Math.round(arrival.after)} min after the first`
                  : "first to arrive"
                : `${arrival.firsts ? `first ${arrival.firsts}× · ` : ""}avg +${Math.round(arrival.after)} min`
          }
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Highlight
          icon="M7 11a4 4 0 100-8 4 4 0 000 8zM17 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a5 5 0 0110 0v1M12 21v-1a5 5 0 0110 0v1"
          tone="bg-emerald-50 text-emerald-800 ring-emerald-200"
          title="Best partner"
          mate={bestPartner}
          name={name}
          onChoose={onChoose}
        >
          {bestPartner &&
            `${record(bestPartner)} together · ${pct(bestPartner)}`}
        </Highlight>
        <Highlight
          icon="M12 21s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.5-7 10-7 10z"
          tone="bg-sky-50 text-sky-800 ring-sky-200"
          title="Most played with"
          mate={goTo}
          name={name}
          onChoose={onChoose}
        >
          {goTo && `${games(goTo.played)} together · ${record(goTo)}`}
        </Highlight>
        <Highlight
          icon="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"
          tone="bg-rose-50 text-rose-800 ring-rose-200"
          title="Toughest opponent"
          mate={toughest}
          name={name}
          onChoose={onChoose}
        >
          {toughest &&
            `Won ${toughest.wins} of ${toughest.wins + toughest.losses} against them`}
        </Highlight>
        <Highlight
          icon="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0z"
          tone="bg-amber-50 text-amber-900 ring-amber-200"
          title="Favourite opponent"
          mate={easiest}
          name={name}
          onChoose={onChoose}
        >
          {easiest &&
            `Won ${easiest.wins} of ${easiest.wins + easiest.losses} against them`}
        </Highlight>
      </div>

      {/* Side by side on wider screens; each list fits its rows to its own width. */}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <GameList
          title="Ranked games"
          ranked
          games={ranked}
          id={id}
          name={name}
          showDate={showDate}
          empty="No ranked games yet. Win a rank-up match (best of 3) against two players a rank above to rank up."
          counted={counted}
          note={seriesNote || undefined}
          seriesKind={current?.kind}
        />
        <GameList
          title="Practice games"
          games={practice}
          id={id}
          name={name}
          showDate={showDate}
          empty="No practice games."
        />
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <MateTable
          title="Partners"
          rows={partners}
          name={name}
          onChoose={onChoose}
        />
        <MateTable
          title="Opponents"
          rows={opponents}
          name={name}
          onChoose={onChoose}
        />
      </div>
    </div>
  );
}

/** A player's games, newest first: ranked set games (marking wins toward the next level) or practice games. */
function GameList({
  title,
  ranked = false,
  games: list,
  id,
  name,
  showDate,
  empty,
  counted,
  note,
  seriesKind,
}: {
  title: string;
  ranked?: boolean;
  /** Ranked games in their current best of 3 toward the next level or same-rank defense. */
  counted?: Set<string>;
  /** Their current best of 3, under the heading. */
  note?: string;
  seriesKind?: SeriesKind;
  games: (Game & { date: string; number: number })[];
  id: string;
  name: (id: string) => string;
  showDate: boolean;
  empty: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 15);
  return (
    <section
      className={`@container d-card d-card-border overflow-hidden bg-base-100 shadow-sm ${ranked ? "ring-1 ring-violet-200" : ""}`}
    >
      <div className="flex items-baseline justify-between border-b border-slate-100 px-4 py-3">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          {title}
          {ranked && (
            <span className="d-badge d-badge-secondary d-badge-soft d-badge-sm font-semibold">
              Set games
            </span>
          )}
        </h3>
        <span className="text-xs text-slate-500">
          {list.length > 0 && `Newest first · ${games(list.length)}`}
        </span>
      </div>
      {note && (
        <p
          className={`border-b px-4 py-2 text-xs font-semibold ${
            seriesKind === "sameRank"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-violet-100 bg-violet-50 text-violet-800"
          }`}
        >
          {seriesKind === "sameRank" ? "▼" : "▲"} {note}
        </p>
      )}
      {list.length === 0 && (
        <p className="px-4 py-3 text-sm text-slate-500">{empty}</p>
      )}
      <ul className="divide-y divide-slate-100">
        {shown.map((g) => {
          const mineA = g.teamA.includes(id);
          const [us, them] = mineA ? [g.teamA, g.teamB] : [g.teamB, g.teamA];
          const result = !g.winner
            ? null
            : (g.winner === "A") === mineA
              ? "W"
              : "L";
          return (
            <li
              key={`${g.date}-${g.id}`}
              className="flex items-center gap-2.5 px-3 py-2.5 @lg:gap-3 @lg:px-4"
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${
                  result === "W"
                    ? "bg-emerald-100 text-emerald-700"
                    : result === "L"
                      ? "bg-rose-100 text-rose-600"
                      : "bg-slate-100 text-slate-400"
                }`}
                title={
                  result === "W"
                    ? "Won"
                    : result === "L"
                      ? "Lost"
                      : g.outOfHours
                        ? "Out of hours"
                        : "No result"
                }
              >
                {result ?? "–"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="leading-snug font-semibold @lg:truncate">
                  with{" "}
                  {us
                    .filter((p) => p !== id)
                    .map(name)
                    .join(" & ")}
                  <span className="font-normal text-slate-500"> vs </span>
                  {them.map(name).join(" & ")}
                </div>
                <div className="text-xs text-slate-500">
                  {showDate && `${longDate(g.date)} · `}Game {g.number} · Court{" "}
                  {g.court}
                </div>
              </div>
              {g.score && (
                <span className="shrink-0 font-black text-slate-800 tabular-nums @lg:text-lg">
                  {mineA ? g.score[0] : g.score[1]}–
                  {mineA ? g.score[1] : g.score[0]}
                </span>
              )}
              {ranked && result && (
                <span
                  className={`w-9 shrink-0 text-right text-sm font-bold tabular-nums @lg:w-12 ${result === "W" ? "text-emerald-700" : "text-slate-500"}`}
                  title="MMR"
                >
                  {signed(result === "W" ? WIN_MMR : LOSS_MMR)}
                </span>
              )}
              {ranked && counted?.has(g.id) && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                    seriesKind === "sameRank"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-violet-100 text-violet-700"
                  }`}
                  title={
                    seriesKind === "sameRank"
                      ? "Same-rank best of 3: the losing team drops a rank"
                      : "Against two players a rank above: part of their best of 3 to rank up"
                  }
                >
                  {seriesKind === "sameRank" ? "▼ Best of 3" : "▲ Best of 3"}
                </span>
              )}
              <span className="hidden w-12 shrink-0 text-right text-sm text-slate-500 tabular-nums @lg:inline">
                {gameTime(g)}
              </span>
            </li>
          );
        })}
      </ul>
      {list.length > shown.length && (
        <button
          className="d-btn d-btn-ghost w-full rounded-none border-t border-slate-100"
          onClick={() => setAll(true)}
        >
          Show all {list.length} games
        </button>
      )}
    </section>
  );
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

/** Level from experience (every game) and MMR (ranked games): all time, whatever the stats show. */
function RatingBar({ rating }: { rating: Rating }) {
  const { level, into, need } = levelOf(rating.xp);
  return (
    <div className="relative mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-black/15 px-4 py-3 ring-1 ring-white/20">
      <div className="flex min-w-48 flex-1 items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-amber-300 text-amber-950 shadow">
          <span className="text-[0.6rem] leading-none font-bold uppercase">
            Level
          </span>
          <span className="text-xl leading-none font-black tabular-nums">
            {level}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex justify-between text-xs font-bold tracking-wide text-teal-100 uppercase">
            <span>Level {level}</span>
            <span className="tabular-nums normal-case">
              {into} / {need} XP
            </span>
          </div>
          <div
            className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/20"
            role="progressbar"
            aria-label={`Level ${level + 1} progress`}
            aria-valuemin={0}
            aria-valuemax={need}
            aria-valuenow={into}
          >
            <div
              className="h-full rounded-full bg-amber-300"
              style={{ width: `${(into / need) * 100}%` }}
            />
          </div>
          <div className="mt-1 text-xs text-teal-50">
            {need - into} XP to level {level + 1} · {rating.xp} XP in all
          </div>
        </div>
      </div>
      {/* Phones: its own row under the level, on one line. */}
      <div
        className="flex w-full items-baseline gap-2 border-t border-white/15 pt-2 sm:block sm:w-auto sm:shrink-0 sm:border-0 sm:pt-0 sm:text-right"
        title={`MMR from ranked set games: ${START_MMR} to start, ${signed(WIN_MMR)} a win, ${signed(LOSS_MMR)} a loss`}
      >
        <div className="text-xs font-bold tracking-wide text-teal-100 uppercase">
          MMR
        </div>
        <div className="text-3xl leading-none font-black tabular-nums">
          {rating.mmr}
        </div>
        <div className="mt-1 text-xs font-bold text-teal-50 tabular-nums">
          {rating.ranked === 0
            ? "No ranked games yet"
            : rating.day && rating.lastDay !== 0
              ? `${signed(rating.lastDay)} on ${new Date(
                  rating.day + "T00:00",
                ).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                })}`
              : `${rating.ranked} ranked ${rating.ranked === 1 ? "game" : "games"}`}
        </div>
      </div>
    </div>
  );
}

/** Rank (skill, 1–7) in a ring like a court's centre circle, with their best of 3 progress. */
function RankRing({
  skill,
  results,
  seriesKind,
}: {
  skill: Skill;
  results: ("W" | "L")[] | null;
  seriesKind?: SeriesKind;
}) {
  const wins = results?.filter((r) => r === "W").length ?? 0;
  const losses = (results?.length ?? 0) - wins;
  return (
    <div className="flex h-28 w-28 shrink-0 flex-col items-center justify-center rounded-full border-[6px] border-white bg-white/10 shadow-lg sm:h-36 sm:w-36 sm:border-8">
      <span className="text-[0.65rem] font-bold tracking-wide text-teal-100 uppercase sm:text-xs">
        Rank
      </span>
      <span className="text-4xl leading-none font-black tabular-nums sm:text-5xl">
        {skill}
      </span>
      <span className="mt-0.5 text-[0.65rem] font-bold sm:text-xs">
        {SKILL_LABELS[skill]}
      </span>
      {results === null ? (
        <span className="mt-1 text-[0.6rem] font-semibold text-teal-50 sm:text-[0.65rem]">
          Top rank
        </span>
      ) : (
        <span
          className="mt-1 flex gap-1"
          title={
            seriesKind === "sameRank"
              ? `Best of 3 (all rank ${skill}): losing team drops to rank ${skill - 1} · ${wins}–${losses}`
              : `Best of 3 to rank ${skill + 1}, in rank-up matches against two rank ${skill + 1}+ players: ${wins}–${losses}`
          }
          aria-label={
            seriesKind === "sameRank"
              ? `Best of 3 defending rank ${skill}: ${wins} won, ${losses} lost`
              : `Best of 3 to rank ${skill + 1}: ${wins} won, ${losses} lost`
          }
        >
          {Array.from({ length: SERIES_GAMES }, (_, n) => (
            <span
              key={n}
              className={`h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5 ${
                results[n] === "W"
                  ? "bg-amber-300"
                  : results[n] === "L"
                    ? "bg-slate-400"
                    : "bg-white/30"
              }`}
            />
          ))}
        </span>
      )}
    </div>
  );
}

function HeroTile({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail: string;
}) {
  return (
    <div className="rounded-2xl bg-white/15 px-3 py-2.5 ring-1 ring-white/20 backdrop-blur-sm">
      <div className="text-xs font-bold tracking-wide text-teal-100 uppercase">
        {label}
      </div>
      <div className="text-2xl font-black tabular-nums">{value}</div>
      <div className="truncate text-xs text-teal-50">{detail}</div>
    </div>
  );
}

function Tile({
  label,
  value,
  detail,
  tone = "",
}: {
  label: string;
  value: ReactNode;
  detail: string;
  tone?: string;
}) {
  return (
    <div className="rounded-2xl bg-base-100 px-4 py-3 shadow-sm ring-1 ring-slate-200">
      <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">
        {label}
      </div>
      <div className={`text-2xl font-black tabular-nums ${tone}`}>{value}</div>
      <div className="truncate text-xs text-slate-500">{detail}</div>
    </div>
  );
}

/** A partner or opponent who stands out; tap to open their stats. */
function Highlight({
  icon,
  tone,
  title,
  mate,
  name,
  onChoose,
  children,
}: {
  icon: string;
  tone: string;
  title: string;
  mate?: MateRecord;
  name: (id: string) => string;
  onChoose: (id: string) => void;
  children?: string | false;
}) {
  return (
    <button
      className={`flex items-center gap-3 rounded-2xl p-3 text-left ring-1 disabled:cursor-default ${tone}`}
      disabled={!mate}
      onClick={() => mate && onChoose(mate.id)}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/70">
        <svg
          viewBox="0 0 24 24"
          className="h-6 w-6"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d={icon} />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold tracking-wide uppercase opacity-80">
          {title}
        </span>
        <span className="block truncate text-lg font-black">
          {mate ? name(mate.id) : "–"}
        </span>
        <span className="block truncate text-sm opacity-80">
          {mate ? children : "Not enough results yet"}
        </span>
      </span>
    </button>
  );
}

/** Partners or opponents with the player's record alongside or against each; tap one to open their stats. */
function MateTable({
  title,
  rows,
  name,
  onChoose,
}: {
  title: string;
  rows: MateRecord[];
  name: (id: string) => string;
  onChoose: (id: string) => void;
}) {
  const players = useRoster();
  return (
    <section className="d-card d-card-border overflow-hidden bg-base-100 shadow-sm">
      <div className="flex items-baseline justify-between border-b border-slate-100 px-4 py-3">
        <h3 className="text-lg font-bold">{title}</h3>
        <span className="text-xs text-slate-500">{rows.length}</span>
      </div>
      <table className="d-table d-table-sm w-full table-fixed tabular-nums">
        <thead>
          <tr>
            <th>Player</th>
            <th className="w-9 text-center">P</th>
            <th className="w-14 text-center">W–L</th>
            <th className="w-14 text-right">Win %</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className={
                players.has(r.id) ? "cursor-pointer hover:bg-slate-50" : ""
              }
              onClick={() => players.has(r.id) && onChoose(r.id)}
            >
              <td className="truncate font-semibold" title={name(r.id)}>
                {name(r.id)}
              </td>
              <td className="text-center">{r.played}</td>
              <td className="text-center">
                <span className="font-bold text-emerald-700">{r.wins}</span>–
                <span className="font-bold text-rose-600">{r.losses}</span>
              </td>
              <td className="text-right font-semibold">{pct(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
