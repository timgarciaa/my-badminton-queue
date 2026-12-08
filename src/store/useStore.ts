import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  costSummary,
  courtBooking,
  courtFeeOf,
  gameShuttleType,
  pricingOf,
  sessionStarted,
  shuttlesInStock,
} from "../lib/cost";
import { heldIds, isSetReady, setIds } from "../lib/plan";
import {
  applySwap,
  dequeue,
  enqueue,
  move,
  placeByArrival,
  pushFront,
  swap,
} from "../lib/queue";
import { isFinishedScore, missingWinner, scoreLeader } from "../lib/stats";
import { clash } from "../lib/schedule";
import {
  applyPromotions,
  seriesDecided,
  skillSnapshot,
} from "../lib/promotion";
import type {
  Attendee,
  CourtBooking,
  Game,
  GameSwap,
  Gender,
  Pair,
  Player,
  Pricing,
  ScheduledGame,
  Season,
  Session,
  SetGame,
  SetGameKind,
  ShuttleType,
  Skill,
} from "../types";

/** A check-in made on a player's phone; ids starting with new- are names not on the list. */
export interface PhoneCheckin {
  id: string;
  name?: string;
  at: number;
}

const uid = () => crypto.randomUUID();
const dayOf = (ms: number) => new Date(ms).toLocaleDateString("en-CA");
const today = () => dayOf(Date.now());

/** Whether play has started: a check-in, a game, the court timer or phone check-in. */
const hasPlay = (s: Session) =>
  s.attendees.length > 0 || s.games.length > 0 || !!s.timer || !!s.remote;

/**
 * The day a session was played: its first game's, or else its first check-in's
 * or court timer's. Undefined before anything happened.
 */
export function playedOn(s: Session): string | undefined {
  const first = s.games.length
    ? Math.min(...s.games.map((g) => g.startedAt))
    : Math.min(
        ...s.attendees.map((a) => a.checkedInAt),
        s.timer?.startedAt ?? Infinity,
      );
  return Number.isFinite(first) ? dayOf(first) : undefined;
}

/**
 * Sessions dated the day they were set up rather than played (before this was
 * fixed, a session kept the date the previous one was closed): dated by play.
 */
export function redate(s: Session): Session {
  const day = playedOn(s);
  return day && day !== s.date ? { ...s, date: day } : s;
}

/** Give an older session (one shuttle price) a shuttle type list. */
export function withShuttleTypes(s: Session): Session {
  if (s.shuttleTypes?.length) return s;
  const type: ShuttleType = {
    id: uid(),
    name: "Shuttle",
    price: s.shuttlePrice,
    extra: s.extraShuttles,
  };
  return {
    ...s,
    shuttleTypes: [type],
    shuttleTypeId: type.id,
    extraShuttles: 0,
  };
}

export function newSession(
  prev?: Pick<
    Session,
    | "courtCount"
    | "courtFee"
    | "courtBooking"
    | "shuttlePrice"
    | "shuttleTypes"
    | "shuttleTypeId"
    | "skillMatch"
    | "helpStruggling"
    | "pricing"
  >,
): Session {
  const courtCount = prev?.courtCount ?? 2;
  // Keep the shuttle types and prices; the counts start again, from what was
  // left last time (or the same starting count, if none was entered).
  const shuttleTypes = prev?.shuttleTypes?.length
    ? prev.shuttleTypes.map((t) => ({
        ...t,
        extra: 0,
        start: t.left ?? t.start,
        left: undefined,
      }))
    : [
        {
          id: uid(),
          name: "Shuttle",
          price: prev?.shuttlePrice ?? 0,
          extra: 0,
        },
      ];
  const shuttleTypeId = shuttleTypes.some((t) => t.id === prev?.shuttleTypeId)
    ? prev!.shuttleTypeId
    : shuttleTypes[0].id;
  return {
    id: uid(),
    date: today(),
    courtCount,
    courtFee: prev?.courtFee ?? 0,
    // The same booking as last time, until changed.
    ...(prev?.courtBooking && { courtBooking: prev.courtBooking }),
    shuttlePrice: prev?.shuttlePrice ?? 0,
    extraShuttles: 0,
    shuttleTypes,
    shuttleTypeId,
    ...(prev?.skillMatch === false && { skillMatch: false }),
    ...(prev?.helpStruggling === false && { helpStruggling: false }),
    // The club pays the same way as last time.
    ...(prev?.pricing && { pricing: prev.pricing }),
    attendees: [],
    queue: [],
    courts: Array(courtCount).fill(null),
    games: [],
    status: "open",
  };
}

/** Arrival times of checked-in players who haven't played yet. */
const newcomers = (attendees: Attendee[]) =>
  new Map(
    attendees
      .filter((a) => a.gamesPlayed === 0)
      .map((a) => [a.playerId, a.checkedInAt]),
  );

/**
 * Check a player in (once). They queue by arrival time among players who
 * haven't played yet (a phone check-in may be accepted late), else at the back.
 */
function addAttendee(s: Session, playerId: string, at: number): Session {
  if (s.attendees.some((a) => a.playerId === playerId)) return s;
  const attendees = [
    ...s.attendees,
    { playerId, checkedInAt: at, gamesPlayed: 0, paid: false, resting: false },
  ];
  return {
    ...s,
    attendees,
    queue: placeByArrival(
      enqueue(s.queue, [playerId]),
      playerId,
      newcomers(attendees),
    ),
  };
}

/** Six letters and digits for the check-in link, without look-alikes (0/O, 1/I). */
function checkinCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (b) => chars[b % chars.length],
  ).join("");
}

/** Whether a court plays winners stay. Ignores the on/off value an early test build saved. */
export const isWinnersStay = (s: Session, court: number) =>
  Array.isArray(s.winnersStay) && s.winnersStay.includes(court);
/** Whether a winners-stay court keeps its winners together instead of splitting them up. */
export const isWinnersTogether = (s: Session, court: number) =>
  !!s.winnersTogether?.includes(court);

/** A whole, non-negative count; undefined when cleared. */
const count = (n?: number) =>
  n === undefined || !Number.isFinite(n)
    ? undefined
    : Math.max(0, Math.round(n));

/** Whether games are matched on skill (on unless turned off). */
export const isSkillMatch = (s: Session) => s.skillMatch !== false;
/** Whether struggling players are partnered with the player on a win streak (on unless turned off). */
export const isHelpStruggling = (s: Session) => s.helpStruggling !== false;

/** Add or remove a court number in a list of courts. */
const withCourt = (list: unknown, court: number, on: boolean) => {
  const rest = (Array.isArray(list) ? (list as number[]) : []).filter(
    (c) => c !== court,
  );
  return on ? [...rest, court].sort((a, b) => a - b) : rest;
};

/** Start a game on a court, taking its players out of the queue. Unchanged if the court is busy. */
function beginGame(
  s: Session,
  court: number,
  teamA: Pair,
  teamB: Pair,
  {
    swap: gameSwap,
    setId,
    stayed,
    shuttleType,
    skills,
  }: {
    swap?: GameSwap;
    setId?: string;
    stayed?: Pair;
    shuttleType?: string;
    /** Set games: players' skill levels now, to judge moving up. */
    skills?: Record<string, Skill>;
  } = {},
): Session {
  if (s.courts[court - 1]) return s;
  const number = Math.max(0, ...s.games.map((g, i) => g.number ?? i + 1)) + 1;
  // Shuttles are reused, but a court's first game needs a new one.
  const firstOnCourt = !s.games.some((g) => g.court === court);
  let type = shuttleType ?? s.shuttleTypeId;
  let shuttles = firstOnCourt ? 1 : 0;
  // None of this type left: open one of the next type that has some, or none.
  if (shuttles && shuttlesInStock(s, type) < 1) {
    const other = s.shuttleTypes?.find((t) => shuttlesInStock(s, t.id) >= 1);
    if (other) type = other.id;
    else shuttles = 0;
  }
  const game: Game = {
    id: uid(),
    number,
    court,
    teamA,
    teamB,
    startedAt: Date.now(),
    shuttles,
  };
  if (type) game.shuttleType = type;
  if (gameSwap) game.swap = gameSwap;
  if (setId) game.set = true;
  const set = s.setGames?.find((g) => g.id === setId);
  if (set?.rankUp) game.series = set.id;
  else if (set?.practice) game.practice = true;
  if (setId && skills) game.skills = skills;
  if (stayed) game.stayed = stayed;
  const ids = [...teamA, ...teamB];
  // The swapped-out player waits first in line for the next game.
  const queue = gameSwap
    ? applySwap(s.queue, gameSwap, [...teamA, ...teamB])
    : s.queue;
  // Ready sets were waiting behind this game; they play next.
  // A rank-up match stays queued for its next game (once all four are free again).
  const setGames = s.setGames
    ?.filter((g) => g.id !== setId || g.rankUp)
    .map((g) =>
      g.id === setId
        ? { ...g, due: undefined }
        : !setId && isSetReady(g, queue)
          ? { ...g, due: true }
          : g,
    );
  return {
    ...s,
    games: [...s.games, game],
    courts: s.courts.map((g, i) => (i === court - 1 ? game.id : g)),
    queue: dequeue(queue, ids),
    setGames,
    // Manual queue changes only hold until the next game starts
    // (a set game doesn't use them, so they carry over).
    ...(setId ? {} : { locked: [], nextTeams: undefined }),
  };
}

/**
 * End a game: record the winner (or that the court time ran out) and the
 * score if given, count the game, and send players (except `keep`) to the queue.
 */
function finishGame(
  s: Session,
  gameId: string,
  winner?: "A" | "B",
  keep: string[] = [],
  outOfHours = false,
  score?: [number, number],
): Session {
  const game = s.games.find((g) => g.id === gameId);
  if (!game || game.endedAt) return s;
  const ids = [...game.teamA, ...game.teamB];
  const back = ids.filter(
    (id) =>
      !keep.includes(id) &&
      s.attendees.some((a) => a.playerId === id && !a.resting),
  );
  return {
    ...s,
    games: s.games.map((g) =>
      g.id === gameId
        ? {
            ...g,
            endedAt: Date.now(),
            winner,
            ...(outOfHours && !winner && { outOfHours: true }),
            ...(score && { score }),
          }
        : g,
    ),
    courts: s.courts.map((c) => (c === gameId ? null : c)),
    attendees: s.attendees.map((a) =>
      ids.includes(a.playerId) ? { ...a, gamesPlayed: a.gamesPlayed + 1 } : a,
    ),
    queue: enqueue(s.queue, back),
    // A rank-up match is over once a team has won 2 of its best of 3.
    setGames: game.series
      ? s.setGames?.filter(
          (set) =>
            set.id !== game.series ||
            !seriesDecided(
              s.games.map((g) => (g.id === gameId ? { ...g, winner } : g)),
              set.id,
            ),
        )
      : s.setGames,
  };
}

/** Mark a player paid or not paid; per game, one who owes for games since they paid settles up. */
function togglePaidIn(s: Session, playerId: string): Session {
  const due = costSummary(s).dues.find((d) => d.playerId === playerId);
  const split = pricingOf(s).style === "split";
  return {
    ...s,
    attendees: s.attendees.map((a) => {
      if (a.playerId !== playerId || !due) return a;
      // Paid, but owes for games played since: settle up.
      if (a.paid && due.owing > 0) return { ...a, paidAmount: due.amount };
      if (a.paid) {
        const { paidAmount: _, ...rest } = a;
        return { ...rest, paid: false };
      }
      return { ...a, paid: true, ...(!split && { paidAmount: due.amount }) };
    }),
  };
}

interface State {
  players: Player[];
  session: Session;
  history: Session[];
  /** Games booked for later; each starts the session by itself at its time. */
  schedule: ScheduledGame[];
  /** Named date ranges for stats. */
  seasons: Season[];

  addPlayer: (name: string, skill: Skill, gender: Gender) => void;
  /** Bulk add (import); gender left unset and skill Intermediate until edited. */
  addPlayers: (names: string[]) => void;
  updatePlayer: (
    id: string,
    patch: Partial<Pick<Player, "name" | "skill" | "gender" | "active">>,
  ) => void;
  deletePlayer: (id: string) => void;

  /** at: when they arrived, if not now (checked in on their phone). */
  checkIn: (playerId: string, at?: number) => void;
  /** Undo a check-in made by mistake; ignored once the player has played or is on court. */
  checkOut: (playerId: string) => void;
  setResting: (playerId: string, resting: boolean) => void;
  /**
   * Correct when a player arrived (e.g. checked in on their phone before
   * getting there). If they haven't played yet, they move to their place in
   * the queue for that time.
   */
  setCheckinTime: (playerId: string, at: number) => void;
  /** Open phone check-in for this session under a new code, with a PIN. */
  openRemote: (pin: string) => void;
  setRemotePin: (pin: string) => void;
  closeRemote: () => void;
  /** Check in players who checked in on their phones; new names wait for admitNewcomer. */
  applyRemote: (checkins: PhoneCheckin[]) => void;
  /** Add a new name from a phone as a player (or as an existing one) and check them in. */
  admitNewcomer: (checkin: PhoneCheckin, existingId?: string) => void;
  /** Ignore a phone check-in. */
  dismissRemote: (id: string) => void;
  /** Mark paid or not paid; per game, a player who owes for games since they paid settles up. */
  togglePaid: (playerId: string) => void;
  /** The same for a past session, e.g. someone who paid a day or two later. */
  togglePaidInHistory: (sessionId: string, playerId: string) => void;
  /** Correct a past session's court booking, and so its court fee. */
  setHistoryCourtBooking: (
    sessionId: string,
    patch: Partial<CourtBooking>,
  ) => void;
  /** Change how players pay, or its amounts. */
  setPricing: (patch: Partial<Pricing>) => void;
  moveInQueue: (playerId: string, delta: number) => void;
  /**
   * Apply a manual change to the queue as shown: the first four become the
   * next game's teams exactly as ordered (A, A, B, B).
   */
  setManualOrder: (order: string[], movedIds: string[]) => void;
  /** Drop manual changes and let the app pick the next game again. */
  clearManual: () => void;
  swapInQueue: (outId: string, inId: string) => void;

  setSessionField: (
    field: "courtFee" | "shuttlePrice" | "extraShuttles",
    value: number,
  ) => void;
  /** Court cards; the court booking (and fee) follows, see setCourtCount. */
  setCourtCount: (n: number) => void;
  /** Change the court booking; the court fee is worked out from it. */
  setCourtBooking: (patch: Partial<CourtBooking>) => void;
  addShuttleType: (name: string, price: number) => void;
  updateShuttleType: (
    id: string,
    patch: Partial<Pick<ShuttleType, "name" | "price" | "extra">>,
  ) => void;
  /** Remove a shuttle type that no game used. */
  removeShuttleType: (id: string) => void;
  /** Shuttle type new games start with. */
  setDefaultShuttleType: (id: string) => void;
  /** Change which shuttle type a game is using. */
  setGameShuttleType: (gameId: string, typeId: string) => void;
  /** Start the session countdown for the booked hours. */
  /** Start the session now, for this many hours (a game that wasn't scheduled). */
  startTimer: (hours: number) => void;
  /** Book games; false (and nothing booked) if one ends before it starts or shares time with another. */
  scheduleGames: (games: { start: number; end: number }[]) => boolean;
  /** Move a booked game; false if it would share time with another. */
  rescheduleGame: (id: string, start: number, end: number) => boolean;
  unscheduleGame: (id: string) => void;
  /** Save a date range as a season; returns its id. */
  addSeason: (season: Omit<Season, "id">) => string;
  updateSeason: (id: string, patch: Partial<Omit<Season, "id">>) => void;
  deleteSeason: (id: string) => void;
  /**
   * Start the session from a booked game: the clock runs from the game's start
   * (even if the app opens late) to its end, and the court booking takes its
   * hours. Nothing happens while the session's clock is already running.
   */
  startScheduled: (id: string) => void;
  /** Forget booked games that are over without having started. */
  dropEnded: (now: number) => void;
  /** Add or take away booked minutes. */
  adjustTimer: (minutes: number) => void;
  stopTimer: () => void;
  /** Shuttles of a type on hand at the start; ignored once the session has started. */
  setShuttlesStart: (typeId: string, n?: number) => void;
  /** Shuttles of a type left, counted at the end; only once the session has started. */
  setShuttlesLeft: (typeId: string, n?: number) => void;

  /** Hold four players for a game together; they play next once all four are free. */
  /** `rankUp`: a best of 3 that counts toward moving up; otherwise one ranked or practice game. */
  addSetGame: (teamA: Pair, teamB: Pair, kind?: SetGameKind) => void;
  removeSetGame: (id: string) => void;

  /** Start a game; `swap` (if any) is applied to the queue first. `setId` marks a set game being played. */
  startGame: (
    court: number,
    teamA: Pair,
    teamB: Pair,
    swap?: GameSwap,
    setId?: string,
  ) => void;
  addShuttle: (gameId: string, delta: number) => void;
  /**
   * Move a game in progress to another court (players went to the wrong one).
   * A game already there trades courts with it. Only the court changes.
   */
  moveGame: (gameId: string, court: number) => void;
  /** End a game with a winner, no result, or out of hours (the court booking ran out), and the score if entered. */
  endGame: (
    gameId: string,
    winner?: "A" | "B",
    outOfHours?: boolean,
    score?: [number, number],
  ) => void;
  /**
   * Winners stay: end the game, send the losers to the queue, and start the
   * next game on the same court with the winners split up (teamA/teamB).
   */
  rotateWinners: (
    gameId: string,
    winner: "A" | "B",
    teamA: Pair,
    teamB: Pair,
    score?: [number, number],
  ) => void;
  /** Turn winners stay on or off for one court. */
  setWinnersStay: (court: number, on: boolean) => void;
  /** On a winners-stay court, split the winners up (default) or keep them together. */
  setWinnersSplit: (court: number, split: boolean) => void;
  /** Turn skill matching on or off for picking and splitting games. */
  setSkillMatch: (on: boolean) => void;
  /** Turn helping struggling players on or off. */
  setHelpStruggling: (on: boolean) => void;
  /** Mark a finished game with no winner as out of hours (court time ran out), or undo it; this session or history. */
  setOutOfHours: (gameId: string, on: boolean) => void;
  /**
   * Set or clear the winner of a finished game, in this session or history. A
   * winner replaces "out of hours", and clears a score that says otherwise.
   */
  setWinner: (gameId: string, winner?: "A" | "B") => void;
  /**
   * Set or clear the score of a finished game, in this session or history. The
   * team ahead becomes the winner (a tie leaves none), except in a game out of
   * hours, where the score is where it stood.
   */
  setScore: (gameId: string, score?: [number, number]) => void;
  /** Give the win to the higher score in games with a final score but no winner (see missingWinner); returns how many. */
  fixMissingWinners: (gameIds: string[]) => number;
  cancelGame: (gameId: string) => void;

  closeSession: () => void;
  resetSession: () => void;
  /** Delete everything on this device: players, the current session and history. */
  clearAll: () => void;
  importData: (data: {
    players: Player[];
    session?: Session;
    history?: Session[];
    schedule?: ScheduledGame[];
    seasons?: Season[];
  }) => void;
}

/** Brings data saved by an older version of the app up to date. */
export function migrateStore(state: unknown, version: number) {
  const st = state as State;
  // v2: shuttle types with their own prices.
  if (version < 2 && st?.session) st.session = withShuttleTypes(st.session);
  // v3: past sessions dated the day they were played, not set up.
  if (version < 3 && st?.history) st.history = st.history.map(redate);
  return st;
}

export const useStore = create<State>()(
  persist(
    (set, get) => {
      // The next session is set up as soon as one closes, maybe days early: it's
      // dated when play starts (see hasPlay) instead.
      const dated = (prev: Session, next: Session) =>
        !hasPlay(prev) && hasPlay(next) ? { ...next, date: today() } : next;
      const updateSession = (fn: (s: Session) => Session) =>
        set((st) => ({ session: dated(st.session, fn(st.session)) }));
      /** Moves up anyone whose set game wins earned it (after a result changes). */
      const promote = () =>
        set((st) => {
          const players = applyPromotions(st.players, [
            st.session,
            ...st.history,
          ]);
          return players === st.players ? st : { players };
        });

      return {
        players: [],
        session: newSession(),
        history: [],
        schedule: [],
        seasons: [],

        addPlayer: (name, skill, gender) =>
          set((st) => ({
            players: [
              ...st.players,
              {
                id: uid(),
                name: name.trim(),
                skill,
                gender,
                active: true,
                createdAt: Date.now(),
              },
            ],
          })),

        addPlayers: (names) =>
          set((st) => {
            const now = Date.now();
            const added: Player[] = names.map((name, i) => ({
              id: uid(),
              name: name.trim(),
              skill: 3,
              active: true,
              createdAt: now + i,
            }));
            return { players: [...st.players, ...added] };
          }),

        updatePlayer: (id, patch) =>
          set((st) => ({
            players: st.players.map((p) =>
              p.id !== id
                ? p
                : patch.skill !== undefined && patch.skill !== p.skill
                  ? // A new level by hand: wins toward the next start again.
                    { ...p, ...patch, skillSince: Date.now() }
                  : { ...p, ...patch },
            ),
          })),

        deletePlayer: (id) =>
          set((st) => ({ players: st.players.filter((p) => p.id !== id) })),

        checkIn: (playerId, at) =>
          updateSession((s) => addAttendee(s, playerId, at ?? Date.now())),

        checkOut: (playerId) =>
          updateSession((s) => {
            const attendee = s.attendees.find((a) => a.playerId === playerId);
            const onCourt = s.games.some(
              (g) => !g.endedAt && [...g.teamA, ...g.teamB].includes(playerId),
            );
            // Only for mistakes: someone who has played stays on the list (and pays).
            if (!attendee || onCourt || attendee.gamesPlayed > 0) return s;
            return {
              ...s,
              attendees: s.attendees.filter((a) => a.playerId !== playerId),
              queue: dequeue(s.queue, [playerId]),
              setGames: s.setGames?.filter(
                (g) => !setIds(g).includes(playerId),
              ),
            };
          }),

        openRemote: (pin) =>
          updateSession((s) => ({
            ...s,
            remote: { code: checkinCode(), key: uid(), pin, handled: [] },
          })),

        setRemotePin: (pin) =>
          updateSession((s) =>
            s.remote ? { ...s, remote: { ...s.remote, pin } } : s,
          ),

        closeRemote: () => updateSession((s) => ({ ...s, remote: undefined })),

        applyRemote: (checkins) =>
          set((st) => {
            const remote = st.session.remote;
            if (!remote) return st;
            const known = new Set(st.players.map((p) => p.id));
            const fresh = checkins.filter(
              (c) => known.has(c.id) && !remote.handled.includes(c.id),
            );
            if (fresh.length === 0) return st;
            let s = st.session;
            for (const c of fresh) s = addAttendee(s, c.id, c.at);
            return {
              session: {
                ...s,
                remote: {
                  ...remote,
                  handled: [...remote.handled, ...fresh.map((c) => c.id)],
                },
              },
            };
          }),

        admitNewcomer: (checkin, existingId) =>
          set((st) => {
            const remote = st.session.remote;
            if (!remote || remote.handled.includes(checkin.id)) return st;
            const player: Player | undefined = existingId
              ? undefined
              : {
                  id: uid(),
                  name: checkin.name ?? "Guest",
                  skill: 3,
                  active: true,
                  createdAt: Date.now(),
                };
            const id = existingId ?? player!.id;
            const s = addAttendee(st.session, id, checkin.at);
            // The player's id too: they checked in by phone.
            return {
              players: player ? [...st.players, player] : st.players,
              session: {
                ...s,
                remote: {
                  ...remote,
                  handled: [...remote.handled, checkin.id, id],
                },
              },
            };
          }),

        dismissRemote: (id) =>
          updateSession((s) =>
            s.remote
              ? {
                  ...s,
                  remote: { ...s.remote, handled: [...s.remote.handled, id] },
                }
              : s,
          ),

        setCheckinTime: (playerId, at) =>
          updateSession((s) => {
            const attendee = s.attendees.find((a) => a.playerId === playerId);
            if (!attendee) return s;
            const attendees = s.attendees.map((a) =>
              a.playerId === playerId ? { ...a, checkedInAt: at } : a,
            );
            if (attendee.gamesPlayed > 0) return { ...s, attendees };
            return {
              ...s,
              attendees,
              queue: placeByArrival(s.queue, playerId, newcomers(attendees)),
            };
          }),

        setResting: (playerId, resting) =>
          updateSession((s) => {
            const onCourt = s.games.some(
              (g) => !g.endedAt && [...g.teamA, ...g.teamB].includes(playerId),
            );
            const attendees = s.attendees.map((a) =>
              a.playerId === playerId ? { ...a, resting } : a,
            );
            // Back from a rest before playing: their place by arrival, not the back.
            const back = () =>
              placeByArrival(
                enqueue(s.queue, [playerId]),
                playerId,
                newcomers(attendees),
              );
            return {
              ...s,
              attendees,
              queue: resting
                ? dequeue(s.queue, [playerId])
                : onCourt
                  ? s.queue
                  : back(),
            };
          }),

        togglePaid: (playerId) =>
          updateSession((s) => togglePaidIn(s, playerId)),

        togglePaidInHistory: (sessionId, playerId) =>
          set((st) => ({
            history: st.history.map((s) =>
              s.id === sessionId ? togglePaidIn(s, playerId) : s,
            ),
          })),

        setHistoryCourtBooking: (sessionId, patch) =>
          set((st) => ({
            history: st.history.map((s) => {
              if (s.id !== sessionId) return s;
              const booking = { ...courtBooking(s), ...patch };
              return {
                ...s,
                courtBooking: booking,
                courtFee: courtFeeOf(booking),
              };
            }),
          })),

        setPricing: (patch) =>
          updateSession((s) => {
            const before = pricingOf(s);
            const pricing = { ...before, ...patch };
            const next = { ...s, pricing };
            if (pricing.style === before.style || pricing.style === "split")
              return next;
            // Players who already paid keep what they paid; anything more is still owed.
            const dues = new Map(
              costSummary(s).dues.map((d) => [d.playerId, d.paid]),
            );
            return {
              ...next,
              attendees: s.attendees.map((a) =>
                a.paid ? { ...a, paidAmount: dues.get(a.playerId) } : a,
              ),
            };
          }),

        setManualOrder: (order, movedIds) =>
          updateSession((s) => {
            const queue = order.filter((id) => s.queue.includes(id));
            // Players held for a set game don't count towards the next normal game.
            const held = heldIds(s.setGames);
            const free = queue.filter((id) => !held.has(id));
            return {
              ...s,
              queue,
              locked: [...new Set([...(s.locked ?? []), ...movedIds])],
              nextTeams:
                free.length >= 4
                  ? { teamA: [free[0], free[1]], teamB: [free[2], free[3]] }
                  : undefined,
            };
          }),

        clearManual: () =>
          updateSession((s) => ({ ...s, locked: [], nextTeams: undefined })),

        moveInQueue: (playerId, delta) =>
          updateSession((s) => ({
            ...s,
            queue: move(s.queue, playerId, delta),
          })),
        swapInQueue: (outId, inId) =>
          updateSession((s) => ({ ...s, queue: swap(s.queue, outId, inId) })),

        setSessionField: (field, value) =>
          updateSession((s) => ({
            ...s,
            [field]: Number.isFinite(value) ? value : 0,
          })),

        setCourtCount: (n) =>
          updateSession((s) => {
            const lastBusy = s.courts.reduce(
              (max, g, i) => (g ? i + 1 : max),
              0,
            );
            const count = Math.max(1, lastBusy, Math.min(6, n));
            const courts = Array.from(
              { length: count },
              (_, i) => s.courts[i] ?? null,
            );
            // The court fee follows the courts: either way until play starts, then only
            // up (a court let go early is still paid for). Sessions with only a fee keep it.
            const booking = s.courtBooking;
            const follow =
              booking &&
              (sessionStarted(s)
                ? count > booking.courts
                : count !== booking.courts);
            const next = follow ? { ...booking, courts: count } : undefined;
            return {
              ...s,
              courtCount: count,
              courts,
              ...(next && { courtBooking: next, courtFee: courtFeeOf(next) }),
            };
          }),

        setCourtBooking: (patch) =>
          updateSession((s) => {
            const booking = { ...courtBooking(s), ...patch };
            return {
              ...s,
              courtBooking: booking,
              courtFee: courtFeeOf(booking),
            };
          }),

        addShuttleType: (name, price) =>
          updateSession((s) => {
            const types = s.shuttleTypes ?? [];
            const type: ShuttleType = {
              id: uid(),
              name: name.trim() || `Shuttle ${types.length + 1}`,
              price,
              extra: 0,
            };
            return { ...s, shuttleTypes: [...types, type] };
          }),
        updateShuttleType: (id, patch) =>
          updateSession((s) => ({
            ...s,
            shuttleTypes: s.shuttleTypes?.map((t) => {
              if (t.id !== id) return t;
              // Can't adjust up past the shuttles of this type still in stock.
              const extra =
                patch.extra === undefined
                  ? t.extra
                  : Math.min(patch.extra, t.extra + shuttlesInStock(s, id));
              return { ...t, ...patch, extra };
            }),
          })),
        removeShuttleType: (id) =>
          updateSession((s) => {
            const types = s.shuttleTypes ?? [];
            if (types.length <= 1 || s.games.some((g) => g.shuttleType === id))
              return s;
            const rest = types.filter((t) => t.id !== id);
            return {
              ...s,
              shuttleTypes: rest,
              shuttleTypeId:
                s.shuttleTypeId === id ? rest[0].id : s.shuttleTypeId,
              games: s.games.map((g) =>
                g.shuttleType === id ? { ...g, shuttleType: undefined } : g,
              ),
            };
          }),
        setDefaultShuttleType: (id) =>
          updateSession((s) => ({ ...s, shuttleTypeId: id })),
        setGameShuttleType: (gameId, typeId) =>
          updateSession((s) => {
            const game = s.games.find((g) => g.id === gameId);
            // The game's shuttles move to the new type, which must have that many in stock.
            if (
              !game ||
              gameShuttleType(s, game) === typeId ||
              shuttlesInStock(s, typeId) < game.shuttles
            )
              return s;
            return {
              ...s,
              games: s.games.map((g) =>
                g.id === gameId ? { ...g, shuttleType: typeId } : g,
              ),
            };
          }),

        startTimer: (hours) =>
          updateSession((s) => ({
            ...s,
            timer: { startedAt: Date.now(), minutes: Math.round(hours * 60) },
          })),
        adjustTimer: (minutes) =>
          updateSession((s) =>
            s.timer
              ? {
                  ...s,
                  timer: {
                    ...s.timer,
                    minutes: Math.max(30, s.timer.minutes + minutes),
                  },
                }
              : s,
          ),
        stopTimer: () => updateSession((s) => ({ ...s, timer: undefined })),

        scheduleGames: (games) => {
          const { schedule } = get();
          const ok = games.every(
            (g, i) =>
              g.end > g.start &&
              !clash(schedule, g.start, g.end) &&
              !clash(
                games.slice(0, i).map((x, j) => ({ ...x, id: String(j) })),
                g.start,
                g.end,
              ),
          );
          if (ok)
            set((st) => ({
              schedule: [
                ...st.schedule,
                ...games.map((g) => ({
                  id: uid(),
                  start: g.start,
                  end: g.end,
                })),
              ],
            }));
          return ok;
        },

        rescheduleGame: (id, start, end) => {
          if (end <= start || clash(get().schedule, start, end, id))
            return false;
          set((st) => ({
            schedule: st.schedule.map((g) =>
              g.id === id ? { ...g, start, end } : g,
            ),
          }));
          return true;
        },

        unscheduleGame: (id) =>
          set((st) => ({ schedule: st.schedule.filter((g) => g.id !== id) })),

        addSeason: (season) => {
          const id = uid();
          set((st) => ({
            seasons: [
              ...st.seasons,
              { ...season, name: season.name.trim(), id },
            ],
          }));
          return id;
        },
        updateSeason: (id, patch) =>
          set((st) => ({
            seasons: st.seasons.map((x) =>
              x.id === id ? { ...x, ...patch } : x,
            ),
          })),
        deleteSeason: (id) =>
          set((st) => ({ seasons: st.seasons.filter((x) => x.id !== id) })),

        startScheduled: (id) =>
          set((st) => {
            const game = st.schedule.find((g) => g.id === id);
            if (!game || st.session.timer) return {};
            const minutes = Math.round((game.end - game.start) / 60_000);
            // Booked hours follow the game; older sessions with only a total fee keep it.
            const booking = st.session.courtBooking && {
              ...st.session.courtBooking,
              hours: minutes / 60,
            };
            const next: Session = {
              ...st.session,
              timer: { startedAt: game.start, minutes },
              scheduled: { start: game.start, end: game.end },
              ...(booking && {
                courtBooking: booking,
                courtFee: courtFeeOf(booking),
              }),
            };
            return {
              session: dated(st.session, next),
              schedule: st.schedule.filter((g) => g.id !== id),
            };
          }),

        dropEnded: (now) =>
          set((st) =>
            st.schedule.some((g) => g.end <= now)
              ? { schedule: st.schedule.filter((g) => g.end > now) }
              : {},
          ),
        setShuttlesStart: (typeId, n) =>
          updateSession((s) =>
            sessionStarted(s)
              ? s
              : {
                  ...s,
                  shuttleTypes: s.shuttleTypes?.map((t) =>
                    t.id === typeId
                      ? { ...t, start: count(n), left: undefined }
                      : t,
                  ),
                },
          ),
        setShuttlesLeft: (typeId, n) =>
          updateSession((s) => {
            if (!sessionStarted(s)) return s;
            const left = count(n);
            return {
              ...s,
              shuttleTypes: s.shuttleTypes?.map((t) =>
                // Can't have more left than there were at the start.
                t.id === typeId && t.start !== undefined
                  ? {
                      ...t,
                      left:
                        left === undefined
                          ? undefined
                          : Math.min(left, t.start),
                    }
                  : t,
              ),
            };
          }),

        addSetGame: (teamA, teamB, kind = "ranked") =>
          updateSession((s) => {
            const ids = [...teamA, ...teamB];
            const set: SetGame = {
              id: uid(),
              teamA,
              teamB,
              createdAt: Date.now(),
              ...(kind === "rankUp" && { rankUp: true }),
              ...(kind === "practice" && { practice: true }),
            };
            const overlaps = (t?: { teamA: Pair; teamB: Pair }) =>
              !!t && setIds(t).some((id) => ids.includes(id));
            return {
              ...s,
              // A player can only be in one set game.
              setGames: [
                ...(s.setGames ?? []).filter((g) => !overlaps(g)),
                set,
              ],
              nextTeams: overlaps(s.nextTeams) ? undefined : s.nextTeams,
            };
          }),

        removeSetGame: (id) =>
          updateSession((s) => ({
            ...s,
            setGames: s.setGames?.filter((g) => g.id !== id),
          })),

        startGame: (court, teamA, teamB, gameSwap, setId) =>
          updateSession((s) =>
            beginGame(s, court, teamA, teamB, {
              swap: gameSwap,
              setId,
              skills: setId
                ? skillSnapshot([...teamA, ...teamB], get().players)
                : undefined,
            }),
          ),

        addShuttle: (gameId, delta) =>
          updateSession((s) => ({
            ...s,
            games: s.games.map((g) => {
              if (g.id !== gameId) return g;
              // Only as many as are left of the game's shuttle type.
              const add = Math.min(
                delta,
                shuttlesInStock(s, gameShuttleType(s, g)),
              );
              return { ...g, shuttles: Math.max(0, g.shuttles + add) };
            }),
          })),

        moveGame: (gameId, court) =>
          updateSession((s) => {
            const game = s.games.find((g) => g.id === gameId);
            if (
              !game ||
              game.endedAt ||
              court === game.court ||
              !(court >= 1 && court <= s.courts.length)
            )
              return s;
            const other = s.courts[court - 1];
            return {
              ...s,
              games: s.games.map((g) =>
                g.id === gameId
                  ? { ...g, court }
                  : g.id === other
                    ? { ...g, court: game.court }
                    : g,
              ),
              courts: s.courts.map((id, i) =>
                i === court - 1 ? gameId : i === game.court - 1 ? other : id,
              ),
            };
          }),

        endGame: (gameId, winner, outOfHours, score) => {
          updateSession((s) =>
            finishGame(s, gameId, winner, [], outOfHours, score),
          );
          promote();
        },

        rotateWinners: (gameId, winner, teamA, teamB, score) => {
          updateSession((s) => {
            const game = s.games.find((g) => g.id === gameId);
            if (!game || game.endedAt) return s;
            const winners = winner === "A" ? game.teamA : game.teamB;
            const ended = finishGame(s, gameId, winner, winners, false, score);
            const next = beginGame(ended, game.court, teamA, teamB, {
              stayed: winners,
              shuttleType: game.shuttleType,
            });
            // Couldn't start (e.g. a player left): winners go back in line instead.
            return next === ended
              ? { ...ended, queue: enqueue(ended.queue, winners) }
              : next;
          });
          promote();
        },

        setWinnersStay: (court, on) =>
          updateSession((s) => ({
            ...s,
            winnersStay: withCourt(s.winnersStay, court, on),
          })),
        setWinnersSplit: (court, split) =>
          updateSession((s) => ({
            ...s,
            winnersTogether: withCourt(s.winnersTogether, court, !split),
          })),

        setSkillMatch: (on) => updateSession((s) => ({ ...s, skillMatch: on })),
        setHelpStruggling: (on) =>
          updateSession((s) => ({ ...s, helpStruggling: on })),

        setOutOfHours: (gameId, on) =>
          set((st) => {
            const fix = (s: Session): Session =>
              s.games.some((g) => g.id === gameId && g.endedAt && !g.winner)
                ? {
                    ...s,
                    games: s.games.map((g) =>
                      g.id === gameId
                        ? { ...g, outOfHours: on || undefined }
                        : g,
                    ),
                  }
                : s;
            return { session: fix(st.session), history: st.history.map(fix) };
          }),

        setWinner: (gameId, winner) => {
          set((st) => {
            const fix = (s: Session): Session =>
              s.games.some((g) => g.id === gameId)
                ? {
                    ...s,
                    games: s.games.map((g) =>
                      g.id === gameId
                        ? {
                            ...g,
                            winner,
                            outOfHours: winner ? undefined : g.outOfHours,
                            score:
                              winner && scoreLeader(g.score) !== winner
                                ? undefined
                                : g.score,
                          }
                        : g,
                    ),
                  }
                : s;
            return { session: fix(st.session), history: st.history.map(fix) };
          });
          promote();
        },

        setScore: (gameId, score) =>
          set((st) => {
            const scored = (g: Game): Game => {
              if (!score) return { ...g, score: undefined };
              // Out of hours keeps a score where play stopped; a final score has its winner.
              if (g.outOfHours && !g.winner && !isFinishedScore(score))
                return { ...g, score };
              const winner = scoreLeader(score);
              return {
                ...g,
                score,
                winner,
                outOfHours: winner ? undefined : g.outOfHours,
              };
            };
            const fix = (s: Session): Session =>
              s.games.some((g) => g.id === gameId && g.endedAt)
                ? {
                    ...s,
                    games: s.games.map((g) =>
                      g.id === gameId ? scored(g) : g,
                    ),
                  }
                : s;
            return { session: fix(st.session), history: st.history.map(fix) };
          }),

        fixMissingWinners: (gameIds) => {
          const ids = new Set(gameIds);
          let fixed = 0;
          const fix = (s: Session): Session =>
            s.games.some((g) => ids.has(g.id) && missingWinner(g))
              ? {
                  ...s,
                  games: s.games.map((g) => {
                    if (!ids.has(g.id) || !missingWinner(g)) return g;
                    fixed++;
                    return {
                      ...g,
                      winner: scoreLeader(g.score),
                      outOfHours: undefined,
                    };
                  }),
                }
              : s;
          set((st) => ({
            session: fix(st.session),
            history: st.history.map(fix),
          }));
          return fixed;
        },

        cancelGame: (gameId) =>
          updateSession((s) => {
            const game = s.games.find((g) => g.id === gameId);
            if (!game || game.endedAt) return s;
            const active = (id: string) =>
              s.attendees.some((a) => a.playerId === id && !a.resting);
            let ids = [...game.teamA, ...game.teamB];
            let queue = s.queue;
            // Undo the swaps too: the original four go back to the front, and
            // the swapped-in players return to right behind them. Skipped for
            // a swapped-out player who has since gone on another court.
            const moves = game.swap
              ? [game.swap, ...(game.swap.also ? [game.swap.also] : [])]
              : [];
            for (const { in: inId, out } of moves) {
              if (!s.queue.includes(out)) continue;
              ids = [...ids.map((id) => (id === inId ? out : id)), inId];
              queue = dequeue(queue, [out]);
            }
            // A cancelled set game goes back to waiting as a set.
            const setGames = game.set
              ? [
                  {
                    id: uid(),
                    teamA: game.teamA,
                    teamB: game.teamB,
                    createdAt: game.startedAt,
                    due: true,
                  },
                  ...(s.setGames ?? []),
                ]
              : s.setGames;
            return {
              ...s,
              games: s.games.filter((g) => g.id !== gameId),
              courts: s.courts.map((c) => (c === gameId ? null : c)),
              queue: pushFront(queue, ids.filter(active)),
              setGames,
            };
          }),

        closeSession: () =>
          set((st) => {
            const now = Date.now();
            const closed: Session = {
              ...st.session,
              date: playedOn(st.session) ?? st.session.date,
              status: "closed",
              games: st.session.games.map((g) =>
                g.endedAt ? g : { ...g, endedAt: now },
              ),
              courts: st.session.courts.map(() => null),
              queue: [],
              remote: undefined,
            };
            return {
              history: [closed, ...st.history],
              session: newSession(st.session),
            };
          }),

        resetSession: () => set((st) => ({ session: newSession(st.session) })),

        clearAll: () =>
          set({
            players: [],
            session: newSession(),
            history: [],
            schedule: [],
            seasons: [],
          }),

        importData: (data) =>
          set((st) => ({
            players: data.players ?? st.players,
            session: data.session ? withShuttleTypes(data.session) : st.session,
            history: data.history?.map(redate) ?? st.history,
            schedule: data.schedule ?? st.schedule,
            seasons: data.seasons ?? st.seasons,
          })),
      };
    },
    {
      name: "mbq-store",
      version: 3,
      migrate: migrateStore,
    },
  ),
);

export function usePlayerMap() {
  const players = useStore((s) => s.players);
  return useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
}
