import { describe, expect, it } from "vitest";
import type { Game, Player, Session, Skill } from "../types";
import { applyPromotions, progress, seriesDecided } from "./promotion";

const player = (id: string, skill: Skill, skillSince?: number): Player => ({
  id,
  name: id,
  skill,
  active: true,
  createdAt: 0,
  skillSince,
});

let t = 100;
/** A rank-up match game (series "m1") a & b won against c & d, with the levels given. */
const win = (
  levels: Record<string, Skill>,
  opts: Partial<Game> = {},
): Game => ({
  id: `g${++t}`,
  court: 1,
  teamA: ["a", "b"],
  teamB: ["c", "d"],
  startedAt: t,
  endedAt: ++t,
  shuttles: 0,
  winner: "A",
  set: true,
  series: "m1",
  skills: levels,
  ...opts,
});

const session = (games: Game[]): Session =>
  ({ id: "s", date: "2026-12-13", games }) as unknown as Session;

describe("moving up: rank-up match (best of 3)", () => {
  const up = { a: 3, b: 2, c: 4, d: 4 } as Record<string, Skill>;
  const lose = (opts: Partial<Game> = {}) => win(up, { winner: "B", ...opts });

  it("moves up after winning 2 against two players a level above", () => {
    const players = [player("a", 3), player("b", 2)];
    expect(applyPromotions(players, [session([win(up)])])).toBe(players);
    expect(progress(players[0], [win(up)])).toEqual(["W"]);
    const out = applyPromotions(players, [session([win(up), win(up)])]);
    expect(out[0]).toMatchObject({ skill: 4 });
    // b is level 2: beating level 4s counts for them too.
    expect(out[1]).toMatchObject({ skill: 3 });
  });

  it("wins it 2–1 after a loss", () => {
    const games = [win(up), lose(), win(up)];
    expect(progress(player("a", 3), games.slice(0, 2))).toEqual(["W", "L"]);
    const [a] = applyPromotions([player("a", 3)], [session(games)]);
    expect(a).toMatchObject({ skill: 4, skillSince: games[2].endedAt });
  });

  it("is over after 2 losses; a new rank-up match starts from scratch", () => {
    const games = [lose(), win(up), lose()];
    expect(applyPromotions([player("a", 3)], [session(games)])[0].skill).toBe(
      3,
    );
    expect(progress(player("a", 3), games)).toEqual([]);
    const next = [...games, win(up, { series: "m2" })];
    expect(progress(player("a", 3), next)).toEqual(["W"]);
  });

  it("only counts games of the same match, and only rank-up matches", () => {
    // One win in each of two matches, and a plain set game: no one moves up.
    const games = [
      win(up),
      win(up, { series: "m2" }),
      win(up, { series: undefined }),
    ];
    expect(applyPromotions([player("a", 3)], [session(games)])[0].skill).toBe(
      3,
    );
  });

  it("needs both opponents at the next level or above (Tim & Uly vs Janner & Ramcey doesn't)", () => {
    const lv = { tim: 4, uly: 5, janner: 5, ramcey: 4 } as Record<
      string,
      Skill
    >;
    const mixed: Partial<Game> = {
      teamA: ["tim", "uly"],
      teamB: ["janner", "ramcey"],
    };
    const out = applyPromotions(
      [player("tim", 4)],
      [session([win(lv, mixed), win(lv, mixed)])],
    );
    expect(out[0].skill).toBe(4);
    const pairs: Partial<Game> = {
      teamA: ["tim", "ramcey"],
      teamB: ["janner", "uly"],
    };
    const won = applyPromotions(
      [player("tim", 4), player("ramcey", 4)],
      [session([win(lv, pairs), win(lv, pairs)])],
    );
    expect(won.map((p) => p.skill)).toEqual([5, 5]);
  });

  it("skips games before the last level change, and stops at level 7", () => {
    const games = [win(up), win(up)];
    expect(progress(player("a", 3, games[1].endedAt), games)).toEqual([]);
    const top = { a: 6, b: 6, c: 7, d: 7 } as Record<string, Skill>;
    const [a] = applyPromotions(
      [player("a", 6)],
      [session([win(top), win(top)])],
    );
    expect(a.skill).toBe(7);
    expect(progress(a, [win(top)])).toBeNull();
  });

  it("knows when a match is decided", () => {
    expect(seriesDecided([win(up), lose()], "m1")).toBe(false);
    expect(seriesDecided([win(up), lose(), lose()], "m1")).toBe(true);
    expect(seriesDecided([win(up), win(up)], "m1")).toBe(true);
  });
});

describe("rank-up match in the app", () => {
  it("queues the best of 3 until a team wins 2, then moves the winners up", async () => {
    const { useStore, newSession } = await import("../store/useStore");
    const ids = ["a", "b", "c", "d"];
    useStore.setState({
      players: [player("a", 3), player("b", 3), player("c", 4), player("d", 4)],
      session: {
        ...newSession(),
        courts: [null],
        courtCount: 1,
        attendees: ids.map((playerId) => ({
          playerId,
          checkedInAt: 0,
          gamesPlayed: 0,
          paid: false,
          resting: false,
        })),
        queue: ids,
      },
      history: [],
    });
    useStore.getState().addSetGame(["a", "b"], ["c", "d"], "rankUp");
    const setId = useStore.getState().session.setGames![0].id;
    const play = (winner: "A" | "B") => {
      useStore
        .getState()
        .startGame(1, ["a", "b"], ["c", "d"], undefined, setId);
      const game = useStore.getState().session.games.at(-1)!;
      expect(game).toMatchObject({
        series: setId,
        skills: { a: 3, b: 3, c: 4, d: 4 },
      });
      useStore.getState().endGame(game.id, winner);
    };
    const skill = (id: string) =>
      useStore.getState().players.find((p) => p.id === id)!.skill;
    const queued = () =>
      useStore.getState().session.setGames?.some((g) => g.id === setId);

    play("A");
    expect(queued()).toBe(true);
    play("B");
    expect(queued()).toBe(true);
    expect(skill("a")).toBe(3);
    play("A");
    expect(queued()).toBe(false);
    expect([skill("a"), skill("b"), skill("c")]).toEqual([4, 4, 4]);
  });
});

describe("set game kinds", () => {
  it("plays one ranked or practice game; neither counts toward moving up", async () => {
    const { useStore, newSession } = await import("../store/useStore");
    const { isRanked } = await import("./rating");
    for (const kind of ["ranked", "practice"] as const) {
      useStore.setState({
        players: [
          player("a", 3),
          player("b", 3),
          player("c", 4),
          player("d", 4),
        ],
        session: { ...newSession(), courts: [null], courtCount: 1 },
        history: [],
      });
      useStore.getState().addSetGame(["a", "b"], ["c", "d"], kind);
      const setId = useStore.getState().session.setGames![0].id;
      useStore
        .getState()
        .startGame(1, ["a", "b"], ["c", "d"], undefined, setId);
      const game = useStore.getState().session.games[0];
      expect(game.series).toBeUndefined();
      expect(isRanked(game)).toBe(kind === "ranked");
      expect(useStore.getState().session.setGames).toEqual([]);
    }
  });
});
