import { useState } from "react";
import { ScoreDialog } from "../components/Score";
import { Standings } from "../components/Standings";
import {
  finishedGames,
  longDate,
  missingWinner,
  scoreLeader,
} from "../lib/stats";
import { EmptyState } from "../components/ui";
import { usePlayerMap, useStore } from "../store/useStore";
import type { Game, GameSwap, Pair, Player } from "../types";

type Scope = "today" | "all";
type Show = "all" | "noresult";

const SWAP_REASON: Record<GameSwap["reason"], string> = {
  rematch: "avoids a rematch",
  repeat: "fresh partners",
  variety: "new people",
  lopsided: "more even game",
  rest: "a rest after 2 in a row",
  fair: "fair share of games",
};

export function GamesPage() {
  const session = useStore((s) => s.session);
  const history = useStore((s) => s.history);
  const players = usePlayerMap();
  const [scope, setScope] = useState<Scope>("today");
  const [show, setShow] = useState<Show>("all");
  const [focus, setFocus] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"games" | "standings">("games");

  const games = finishedGames(
    scope === "today" ? [session] : [session, ...history],
  );
  const fixMissing = useStore((s) => s.fixMissingWinners);
  // Games still missing a winner: out-of-hours games have their result, unless the score shows it finished.
  const pending = (g: Game) => !g.winner && (!g.outOfHours || missingWinner(g));
  const noResult = games.filter(pending).length;
  const missing = games.filter(missingWinner);
  const shown = games
    .filter((g) => show === "all" || pending(g))
    .filter((g) => !focus || [...g.teamA, ...g.teamB].includes(focus));
  const focused = focus ? players.get(focus) : undefined;
  const sessions =
    history.filter((h) => h.games.length).length +
    (session.games.length ? 1 : 0);

  return (
    <div className="flex min-h-full flex-col gap-3.5 p-3.5 sm:p-5 lg:grid lg:h-full lg:grid-cols-[1fr_24rem] lg:gap-5">
      {/* Mobile switcher between Games and Standings */}
      <div
        role="tablist"
        aria-label="Games view"
        className="d-tabs d-tabs-box grid grid-cols-2 lg:hidden"
      >
        <button
          role="tab"
          aria-selected={mobilePane === "games"}
          className={`d-tab gap-1.5 font-semibold ${mobilePane === "games" ? "d-tab-active" : ""}`}
          onClick={() => setMobilePane("games")}
        >
          Games
          <span className="d-badge d-badge-sm d-badge-ghost tabular-nums">
            {shown.length}
          </span>
        </button>
        <button
          role="tab"
          aria-selected={mobilePane === "standings"}
          className={`d-tab font-semibold ${mobilePane === "standings" ? "d-tab-active" : ""}`}
          onClick={() => setMobilePane("standings")}
        >
          Standings
        </button>
      </div>

      <section
        className={`d-card d-card-border min-w-0 flex-1 flex-col overflow-hidden bg-base-100 shadow-sm lg:flex ${
          mobilePane === "games" ? "flex" : "hidden"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 px-3.5 py-3 sm:gap-3 sm:px-4">
          <div role="tablist" className="d-tabs d-tabs-box d-tabs-sm">
            {(["today", "all"] as Scope[]).map((s) => (
              <button
                key={s}
                role="tab"
                className={`d-tab font-semibold ${scope === s ? "d-tab-active" : ""}`}
                onClick={() => setScope(s)}
              >
                {s === "today" ? "This session" : "All time"}
              </button>
            ))}
          </div>
          <div role="tablist" className="d-tabs d-tabs-border">
            <button
              role="tab"
              className={`d-tab gap-1.5 font-semibold ${show === "all" ? "d-tab-active" : ""}`}
              onClick={() => setShow("all")}
            >
              All games{" "}
              <span className="d-badge d-badge-sm d-badge-ghost">
                {games.length}
              </span>
            </button>
            <button
              role="tab"
              className={`d-tab gap-1.5 font-semibold ${show === "noresult" ? "d-tab-active" : ""}`}
              onClick={() => setShow("noresult")}
            >
              No result
              <span
                className={`d-badge d-badge-sm ${noResult ? "d-badge-warning" : "d-badge-ghost"}`}
              >
                {noResult}
              </span>
            </button>
          </div>
          {focused && (
            <button
              className="d-btn d-btn-sm d-btn-primary d-btn-soft ml-auto"
              onClick={() => setFocus(null)}
            >
              {focused.name}&apos;s games
              <span aria-hidden>✕</span>
            </button>
          )}
        </div>
        {missing.length > 0 && (
          <div
            role="alert"
            className="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-2.5 text-amber-900 ring-1 ring-amber-200"
          >
            <span className="min-w-0 flex-1 text-sm">
              <strong>
                {missing.length}{" "}
                {missing.length === 1 ? "game has" : "games have"} a final score
                but no winner.
              </strong>{" "}
              The higher score should have won.
            </span>
            <button
              className="d-btn d-btn-sm d-btn-warning"
              onClick={() => fixMissing(missing.map((g) => g.id))}
            >
              Give {missing.length === 1 ? "it" : "them"} the win
            </button>
          </div>
        )}
        <p className="px-4 pt-3 text-xs text-slate-500">
          Tap a team to set or clear the winner. Tap between the teams to add a
          score (optional).
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-2">
          {shown.length === 0 ? (
            <EmptyState>
              {games.length === 0
                ? "Finished games will show up here."
                : show === "noresult"
                  ? "Every game has a result."
                  : "No games match."}
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {shown.map((g) => (
                <GameRow
                  key={g.id}
                  game={g}
                  players={players}
                  showDate={scope === "all"}
                  focus={focus}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      <div
        className={
          mobilePane === "standings"
            ? "flex min-h-0 flex-1 flex-col"
            : "hidden lg:flex lg:min-h-0 lg:flex-col"
        }
      >
        <Standings
          className="min-h-0 flex-1"
          games={games}
          title={scope === "today" ? "Standings" : "All-time standings"}
          subtitle={
            scope === "today"
              ? `${longDate(session.date)} · ${games.length} ${games.length === 1 ? "game" : "games"}`
              : `${sessions} ${sessions === 1 ? "session" : "sessions"} · ${games.length} games`
          }
          filename={`standings-${scope === "today" ? session.date : "all-time"}.png`}
          focus={focus}
          onFocus={(id) => {
            setFocus(id);
            if (id) setMobilePane("games");
          }}
        />
      </div>
    </div>
  );
}

function GameRow({
  game,
  players,
  showDate,
  focus,
}: {
  game: Game & { date: string; number: number };
  players: Map<string, Player>;
  showDate: boolean;
  focus: string | null;
}) {
  const setWinner = useStore((s) => s.setWinner);
  const setOutOfHours = useStore((s) => s.setOutOfHours);
  const missing = missingWinner(game);
  const leader = scoreLeader(game.score);
  const [scoring, setScoring] = useState(false);
  const shuttleTypes = useStore((s) => s.session.shuttleTypes);
  const mins = Math.round(
    ((game.endedAt ?? game.startedAt) - game.startedAt) / 60_000,
  );
  const time = new Date(game.startedAt).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const name = (id: string) => players.get(id)?.name ?? "?";
  const shuttle =
    shuttleTypes && shuttleTypes.length > 1
      ? shuttleTypes.find((t) => t.id === game.shuttleType)?.name
      : undefined;

  const team = (side: "A" | "B", pair: Pair) => {
    const won = game.winner === side;
    const lost = !!game.winner && !won;
    return (
      <button
        onClick={() => setWinner(game.id, won ? undefined : side)}
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border px-2 py-2 text-left transition active:scale-[0.98] sm:gap-2 sm:px-3 ${
          won
            ? "border-emerald-300 bg-emerald-50"
            : lost
              ? "border-slate-200 bg-white text-slate-400"
              : "border-slate-200 bg-white"
        }`}
      >
        <span className="min-w-0 flex-1 text-sm leading-tight sm:text-base">
          {pair.map((id) => (
            <span
              key={id}
              className={`block truncate font-semibold ${id === focus ? "text-teal-700 underline" : ""}`}
            >
              {name(id)}
            </span>
          ))}
        </span>
        {won && (
          <span className="d-badge d-badge-success d-badge-xs sm:d-badge-sm shrink-0 font-bold">
            WIN
          </span>
        )}
      </button>
    );
  };

  return (
    <li
      className={`d-card d-card-border bg-base-100 px-3 py-2.5 ${
        game.winner
          ? ""
          : game.outOfHours && !missing
            ? "border-l-4 border-l-slate-300"
            : "border-l-4 border-l-amber-400"
      }`}
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2 md:block md:w-28 md:shrink-0">
          <p className="text-sm font-bold text-slate-800 md:text-base">
            Game {game.number}
          </p>
          <p className="text-xs text-slate-500">
            {showDate && `${game.date} · `}Court {game.court} · {time}
          </p>
          <p className="text-xs text-slate-500">
            {mins} min
            {game.shuttles > 0 && ` · ${game.shuttles} ${shuttle ?? "new"}`}
          </p>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
          {team("A", game.teamA)}
          <button
            className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl hover:bg-slate-50 sm:h-14 sm:w-14"
            onClick={() => setScoring(true)}
            aria-label={
              game.score
                ? `Score ${game.score[0]}–${game.score[1]}, change`
                : "Add the score"
            }
          >
            {game.score ? (
              <span className="text-sm font-black whitespace-nowrap text-slate-800 tabular-nums sm:text-base">
                {game.score[0]}–{game.score[1]}
              </span>
            ) : (
              <>
                <span className="text-xs font-bold text-slate-400">VS</span>
                <span className="text-[11px] font-semibold text-teal-700 sm:text-xs">
                  + Score
                </span>
              </>
            )}
          </button>
          {team("B", game.teamB)}
        </div>
      </div>
      {(game.swap || game.set || !game.winner) && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs md:pl-31">
          {missing && leader && (
            <>
              <span className="font-semibold text-amber-700">
                {game.score![0]}–{game.score![1]} but no winner
              </span>
              <button
                className="d-btn d-btn-sm d-btn-warning d-btn-soft"
                onClick={() => setWinner(game.id, leader)}
              >
                {(leader === "A" ? game.teamA : game.teamB)
                  .map(name)
                  .join(" & ")}{" "}
                won
              </button>
            </>
          )}
          {!game.winner &&
            !missing &&
            (game.outOfHours ? (
              <span className="font-semibold text-slate-500">
                Out of hours · no winner
              </span>
            ) : (
              <span className="font-semibold text-amber-700">
                No result yet
              </span>
            ))}
          {!game.winner && !missing && (
            <button
              className={`d-btn d-btn-sm ${game.outOfHours ? "d-btn-ghost text-slate-500" : "d-btn-warning d-btn-soft"}`}
              onClick={() => setOutOfHours(game.id, !game.outOfHours)}
              title={
                game.outOfHours
                  ? "Back to no result"
                  : "The court time ran out before this game finished"
              }
            >
              {game.outOfHours ? "Undo" : "Mark out of hours"}
            </button>
          )}
          {game.set && (
            <span className="font-semibold text-violet-700">
              {game.series
                ? "Set game · Rank up best of 3"
                : game.practice
                  ? "Set game · Practice"
                  : "Set game · Ranked"}
            </span>
          )}
          {game.swap && (
            <span className="text-sky-700">
              {name(game.swap.in)} in for {name(game.swap.out)}
              {game.swap.also &&
                `, ${name(game.swap.also.in)} for ${name(game.swap.also.out)}`}{" "}
              · {SWAP_REASON[game.swap.reason]}
            </span>
          )}
        </p>
      )}
      {scoring && (
        <ScoreDialog
          game={game}
          title={`Score · Game ${game.number}${showDate ? ` · ${game.date}` : ""}`}
          teamName={(side) =>
            (side === "A" ? game.teamA : game.teamB).map(name).join(" & ")
          }
          onClose={() => setScoring(false)}
        />
      )}
    </li>
  );
}
