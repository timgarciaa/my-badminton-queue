import { describe, expect, it } from "vitest";
import type { Game } from "../types";
import { levelOf, ratingsOf } from "./rating";

let t = 0;
const game = (
  a: [string, string],
  b: [string, string],
  winner?: "A" | "B",
  set = true,
): Game => ({
  id: `g${++t}`,
  court: 1,
  teamA: a,
  teamB: b,
  startedAt: t,
  endedAt: t + 1,
  shuttles: 0,
  winner,
  set,
});

describe("ratings", () => {
  it("only set games change MMR; every game earns XP", () => {
    const r = ratingsOf([
      game(["a", "b"], ["c", "d"], "A", false),
      game(["a", "b"], ["c", "d"], "B", false),
    ]);
    expect(r.get("a")).toMatchObject({ mmr: 2000, xp: 45, ranked: 0, last: 0 });
    expect(r.get("d")).toMatchObject({ mmr: 2000, xp: 45, ranked: 0 });
  });

  it("starts at 2000, +25 a win, -20 a loss, XP for every game", () => {
    const r = ratingsOf([
      game(["a", "b"], ["c", "d"], "A"),
      game(["a", "c"], ["b", "d"], "B"),
      game(["a", "d"], ["b", "c"]),
    ]);
    expect(r.get("a")).toMatchObject({
      mmr: 2005,
      xp: 30 + 15 + 20,
      last: -20,
    });
    expect(r.get("b")).toMatchObject({ mmr: 2050, xp: 80, last: 25 });
    expect(r.get("d")).toMatchObject({ mmr: 2005, xp: 65, last: 25 });
  });

  it("skips unfinished games", () => {
    const g = { ...game(["a", "b"], ["c", "d"], "A"), endedAt: undefined };
    expect(ratingsOf([g]).size).toBe(0);
  });

  it("counts MMR change on the latest day only", () => {
    const g1 = game(["a", "b"], ["c", "d"], "A");
    const g2 = game(["a", "b"], ["c", "d"], "B");
    const g3 = game(["a", "b"], ["c", "d"], "A");
    const day = (g: Game) => (g === g1 ? "2026-12-01" : "2026-12-08");
    expect(ratingsOf([g1, g2, g3], day).get("a")).toMatchObject({
      lastDay: 5,
      day: "2026-12-08",
    });
  });
});

describe("levelOf", () => {
  it("needs 100, then 200, then 300 XP", () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelOf(99).level).toBe(1);
    expect(levelOf(100)).toEqual({ level: 2, into: 0, need: 200 });
    expect(levelOf(350)).toEqual({ level: 3, into: 50, need: 300 });
  });
});
