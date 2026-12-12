import { useState } from "react";
import { heldIds } from "../lib/plan";
import { useStore } from "../store/useStore";
import { MAX_SKILL, MIN_SKILL, type Player, type SetGameKind } from "../types";

const KINDS: [SetGameKind, string][] = [
  ["rankUp", "Rank up · best of 3"],
  ["ranked", "Ranked · 1 game"],
  ["practice", "Practice · 1 game"],
];
import { PlayerTags } from "./ui";

/**
 * Pick four players who asked to play together: the first two tapped are one
 * team, the next two the other.
 */
export function SetGameDialog({
  players,
  onClose,
}: {
  players: Map<string, Player>;
  onClose: () => void;
}) {
  const session = useStore((s) => s.session);
  const addSetGame = useStore((s) => s.addSetGame);
  const [picked, setPicked] = useState<string[]>([]);
  /** A rank-up best of 3 by default. */
  const [kind, setKind] = useState<SetGameKind>("rankUp");
  const held = heldIds(session.setGames);
  const choices = session.attendees
    .map((a) => players.get(a.playerId))
    .filter((p): p is Player => !!p && !held.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  const toggle = (id: string) =>
    setPicked((ids) =>
      ids.includes(id)
        ? ids.filter((x) => x !== id)
        : ids.length < 4
          ? [...ids, id]
          : ids,
    );

  const save = () => {
    if (picked.length !== 4) return;
    addSetGame([picked[0], picked[1]], [picked[2], picked[3]], kind);
    onClose();
  };

  const slot = (i: number) => {
    const p = picked[i] ? players.get(picked[i]) : undefined;
    return (
      <span
        className={`min-w-0 flex-1 truncate ${p ? "font-semibold" : "text-slate-400"}`}
      >
        {p?.name ?? "Tap a player"}
      </span>
    );
  };

  return (
    <div className="d-modal d-modal-open" role="dialog" aria-modal="true">
      <div className="d-modal-box flex max-h-[calc(100%-3rem)] w-full max-w-3xl flex-col gap-4">
        <div>
          <h2 className="text-xl font-bold">Set a game</h2>
          <p className="text-sm text-slate-500">
            Tap the first team, then the second. They skip other games and play
            next once all four are free.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-3">
          <div className="flex gap-2 rounded-xl border-l-4 border-teal-500 bg-teal-50 px-3 py-2">
            {slot(0)}
            <span className="text-slate-400">&amp;</span>
            {slot(1)}
          </div>
          <span className="text-center text-xs font-bold text-slate-400">
            VS
          </span>
          <div className="flex gap-2 rounded-xl border-l-4 border-amber-400 bg-amber-50 px-3 py-2">
            {slot(2)}
            <span className="text-slate-400">&amp;</span>
            {slot(3)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="d-join d-join-vertical w-full sm:d-join-horizontal sm:w-auto"
            role="radiogroup"
            aria-label="Kind of set game"
          >
            {KINDS.map(([k, label]) => (
              <button
                key={k}
                className={`d-btn d-join-item ${kind === k ? (k === "practice" ? "d-btn-neutral" : "d-btn-secondary") : ""}`}
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="min-w-0 flex-1 text-sm text-slate-500">
            {kind === "rankUp"
              ? movingUpHint(picked, players)
              : kind === "ranked"
                ? "One competitive game. It's ranked, but doesn't count toward ranking up."
                : "One game for fun; it isn't ranked."}
          </p>
        </div>
        <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 overflow-y-auto p-0.5 pb-1 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
          {choices.map((p) => {
            const i = picked.indexOf(p.id);
            const tone =
              i < 0
                ? "border-slate-200 bg-white"
                : i < 2
                  ? "border-teal-500 bg-teal-100"
                  : "border-amber-400 bg-amber-100";
            return (
              <button
                key={p.id}
                onClick={() => toggle(p.id)}
                className={`d-btn h-auto min-h-14 justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left font-semibold active:translate-none ${tone}`}
              >
                <span className="leading-tight">{p.name}</span>
                <PlayerTags player={p} />
              </button>
            );
          })}
        </div>
        <div className="d-modal-action mt-0">
          <button className="d-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="d-btn d-btn-primary"
            disabled={picked.length !== 4}
            onClick={save}
          >
            Set game
          </button>
        </div>
      </div>
      <button
        className="d-modal-backdrop"
        aria-label="Close"
        onClick={onClose}
      />
    </div>
  );
}

/**
 * Who can move up or drop in a rank-up best-of-3 set game: a player whose two
 * opponents are both at least a rank above them ranks up by winning 2 of 3; if
 * all four players share the same rank (2–7), the losing team drops 1 rank.
 */
function movingUpHint(picked: string[], players: Map<string, Player>) {
  const rule =
    "Plays a best of 3 with these teams. Winning 2 ranks up anyone whose two opponents are both a rank above them; if all four are the same rank, the losing team drops a rank.";
  if (picked.length !== 4) return rule;
  const p = picked.map((id) => players.get(id));
  if (p.some((x) => !x)) return rule;
  const [a1, a2, b1, b2] = p as Player[];
  if (a1.skill === a2.skill && a1.skill === b1.skill && a1.skill === b2.skill) {
    if (a1.skill <= MIN_SKILL)
      return "Best of 3. All four are rank 1, so no one can move up or drop.";
    return `Best of 3. All four are rank ${a1.skill}: the losing team drops to rank ${a1.skill - 1}.`;
  }
  const can = (me: Player, them: Player[]) =>
    me.skill < MAX_SKILL && them.every((o) => o.skill >= me.skill + 1);
  const up = [
    ...[a1, a2].filter((x) => can(x, [b1, b2])),
    ...[b1, b2].filter((x) => can(x, [a1, a2])),
  ];
  if (!up.length)
    return "Best of 3. No one here can rank up: they'd need both opponents a rank above them (or all four the same rank).";
  return `Best of 3. Winning 2 ranks up ${up
    .map((x) => `${x.name} (to rank ${x.skill + 1})`)
    .join(", ")}.`;
}
