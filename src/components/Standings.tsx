import { shareImage, standingsImage, winsImage } from "../lib/shareImage";
import {
  ordinal,
  places,
  standings,
  winsPlaces,
  winsStandings,
} from "../lib/stats";
import { usePlayerMap } from "../store/useStore";
import type { Game } from "../types";
import { PlayerTags } from "./ui";

/** Colours for 1st, 2nd and 3rd place: the badge and the bracket joining ties. */
const MEDAL: Record<number, { badge: string; bracket: string }> = {
  1: { badge: "bg-amber-300 text-amber-950", bracket: "border-amber-400" },
  2: { badge: "bg-slate-300 text-slate-800", bracket: "border-slate-400" },
  3: { badge: "bg-orange-200 text-orange-900", bracket: "border-orange-300" },
};

/**
 * The place cell of row i (1st, 2nd...), once per tie: it spans the tied rows
 * with a bracket joining them. Renders nothing on the other tied rows.
 */
export function PlaceCell({ places, i }: { places: number[]; i: number }) {
  const place = places[i];
  if (place === places[i - 1]) return null;
  const tied = places.filter((p) => p === place).length;
  return (
    <td rowSpan={tied} className="relative px-2">
      <span
        className={`d-badge d-badge-sm w-10 font-bold ${MEDAL[place]?.badge ?? "d-badge-ghost"}`}
      >
        {ordinal(place)}
      </span>
      {tied > 1 && (
        <span
          aria-label={`${tied} tied`}
          className={`absolute top-3 right-1 bottom-3 w-2 rounded-l-md border-y-2 border-l-2 ${MEDAL[place]?.bracket ?? "border-slate-300"}`}
        />
      )}
    </td>
  );
}

export function ShareIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
    </svg>
  );
}

/**
 * Standings for the given games, with a Share button that sends them as an
 * image (instead of a screenshot). Tapping a player calls onFocus, if given.
 */
export function Standings({
  games,
  title,
  subtitle,
  filename,
  focus,
  onFocus,
  hint = "Tap a player to see their games",
  className = "",
}: {
  games: Game[];
  /** For the shared image, e.g. "All-time standings". */
  title: string;
  subtitle: string;
  filename: string;
  focus?: string | null;
  onFocus?: (id: string | null) => void;
  /** Under the title when players can be tapped. */
  hint?: string;
  className?: string;
}) {
  const players = usePlayerMap();
  const ranked = standings(games)
    .map((s) => ({ ...s, player: players.get(s.id) }))
    .filter((s) => s.player);
  const place = places(ranked);

  const share = () => {
    const rows = ranked.map((s, i) => ({
      ...s,
      name: s.player!.name,
      place: place[i],
    }));
    void shareImage(standingsImage(rows, { title, subtitle }), filename, title);
  };

  return (
    <section
      className={`d-card d-card-border bg-base-100 shadow-sm flex flex-col overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-lg font-bold">Standings</h2>
          {onFocus && <p className="text-xs text-slate-500">{hint}</p>}
        </div>
        <button
          className="d-btn d-btn-primary d-btn-soft h-11"
          disabled={ranked.length === 0}
          onClick={share}
        >
          <ShareIcon />
          Share
        </button>
      </div>
      {ranked.length === 0 ? (
        <p className="p-5 text-slate-500">No records yet.</p>
      ) : (
        <div className="overflow-y-auto">
          {/* Fixed columns: a long name is shortened instead of pushing W, L and Win % off the panel. */}
          <table className="d-table d-table-pin-rows d-table-sm w-full table-fixed tabular-nums">
            <thead>
              <tr className="bg-white">
                <th className="w-14 sm:w-16">#</th>
                <th>Player</th>
                <th className="w-9 text-center sm:w-11">W</th>
                <th className="w-9 text-center sm:w-11">L</th>
                <th className="w-16 text-right sm:w-18">Win %</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((s, i) => (
                <tr
                  key={s.id}
                  className={
                    onFocus
                      ? `cursor-pointer ${focus === s.id ? "bg-teal-50" : "hover:bg-slate-50"}`
                      : ""
                  }
                  onClick={
                    onFocus && (() => onFocus(focus === s.id ? null : s.id))
                  }
                >
                  <PlaceCell places={place} i={i} />
                  <td>
                    <span className="flex items-center gap-1.5 sm:gap-2">
                      <span
                        className="min-w-0 truncate text-sm font-semibold sm:text-base"
                        title={s.player!.name}
                      >
                        {s.player!.name}
                      </span>
                      <PlayerTags player={s.player!} />
                    </span>
                    <span className="text-xs text-slate-400">
                      {s.played} played
                    </span>
                  </td>
                  <td className="text-center text-base font-bold text-emerald-700">
                    {s.wins}
                  </td>
                  <td className="text-center text-base font-bold text-rose-600">
                    {s.losses}
                  </td>
                  <td className="text-right">
                    <span className="font-semibold">
                      {s.rate === null ? "–" : `${Math.round(s.rate * 100)}%`}
                    </span>
                    {s.rate !== null && (
                      <progress
                        className="d-progress d-progress-success ml-auto block h-1 w-full"
                        value={s.rate}
                        max={1}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * Wins leaderboard: players with at least one win, by wins alone, with no
 * losses or win %. Share sends it as an image.
 */
export function WinsStandings({
  games,
  title,
  subtitle,
  filename,
  className = "",
}: {
  games: Game[];
  /** For the shared image, e.g. "All-time wins". */
  title: string;
  subtitle: string;
  filename: string;
  className?: string;
}) {
  const players = usePlayerMap();
  const name = (id: string) => players.get(id)?.name ?? "";
  const ranked = winsStandings(games, name).filter((r) => players.has(r.id));
  const place = winsPlaces(ranked);
  const most = Math.max(1, ...ranked.map((r) => r.wins));

  const share = () => {
    const rows = ranked.map((r, i) => ({
      name: name(r.id),
      wins: r.wins,
      place: place[i],
    }));
    void shareImage(winsImage(rows, { title, subtitle }), filename, title);
  };

  return (
    <section
      className={`d-card d-card-border bg-base-100 shadow-sm flex flex-col overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-lg font-bold">Wins</h2>
          <p className="text-xs text-slate-500">Ranked by games won only</p>
        </div>
        <button
          className="d-btn d-btn-primary d-btn-soft h-11"
          disabled={ranked.length === 0}
          onClick={share}
        >
          <ShareIcon />
          Share
        </button>
      </div>
      {ranked.length === 0 ? (
        <p className="p-5 text-slate-500">No wins yet.</p>
      ) : (
        <div className="overflow-y-auto">
          <table className="d-table d-table-pin-rows d-table-sm w-full table-fixed tabular-nums">
            <thead>
              <tr className="bg-white">
                <th className="w-14 sm:w-16">#</th>
                <th>Player</th>
                <th className="w-24 text-right sm:w-32">Wins</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r, i) => (
                <tr key={r.id}>
                  <PlaceCell places={place} i={i} />
                  <td>
                    <span className="flex items-center gap-1.5 sm:gap-2">
                      <span
                        className="min-w-0 truncate text-sm font-semibold sm:text-base"
                        title={name(r.id)}
                      >
                        {name(r.id)}
                      </span>
                      <PlayerTags player={players.get(r.id)!} />
                    </span>
                  </td>
                  <td className="text-right">
                    <span className="text-base font-bold text-amber-700">
                      {r.wins}
                    </span>
                    <progress
                      className="d-progress d-progress-warning ml-auto block h-1 w-full"
                      value={r.wins}
                      max={most}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
