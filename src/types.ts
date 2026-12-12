export type Skill = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The lowest level; nobody drops below here. */
export const MIN_SKILL: Skill = 1;
/** The top level; nobody moves up from here. */
export const MAX_SKILL: Skill = 7;

export const SKILL_LABELS: Record<Skill, string> = {
  1: "Beginner",
  2: "Low-Int",
  3: "Intermediate",
  4: "High-Int",
  5: "Advanced",
  6: "Expert",
  7: "Elite",
};

export type Gender = "M" | "F";

export const GENDER_LABELS: Record<Gender, string> = { M: "Male", F: "Female" };

export interface Player {
  id: string;
  name: string;
  skill: Skill;
  /**
   * When their skill level last changed (by hand, moving up or dropping). Only
   * set games after this count toward rank changes; missing: since they were added.
   */
  skillSince?: number;
  /** Missing on players created before gender was added. */
  gender?: Gender;
  active: boolean;
  createdAt: number;
}

export interface Attendee {
  playerId: string;
  checkedInAt: number;
  gamesPlayed: number;
  paid: boolean;
  /** Present but sitting out (resting or left early); still pays. */
  resting: boolean;
  /**
   * Per game or fixed pricing: what they had paid. Games played after that,
   * or a higher fee after a switch, are still owed. Missing: paid in full.
   */
  paidAmount?: number;
}

export type Pair = [string, string];

/** A queue swap applied automatically when the game started. */
export interface GameSwap {
  /** Player moved up from further back in the queue. */
  in: string;
  /** Player who was next up and now waits for the following game. */
  out: string;
  reason: "rematch" | "repeat" | "variety" | "lopsided" | "rest" | "fair";
  /** A second player swapped in, when one swap couldn't avoid a repeat partnership. */
  also?: { in: string; out: string };
}

/** A kind of shuttlecock used in a session (e.g. Vortex, XP2), with its own price. */
export interface ShuttleType {
  id: string;
  name: string;
  price: number;
  /** Manual adjustment on top of shuttles counted from games. */
  extra: number;
  /** On hand before the session; locked once it starts. */
  start?: number;
  /** Left at the end, counted to see how many were used. */
  left?: number;
}

/** The court booking the court fee is worked out from. */
export interface CourtBooking {
  courts: number;
  hours: number;
  /** Per court, per hour. */
  rate: number;
}

/** How players pay. */
export type PricingStyle = "split" | "perGame" | "flat";

/**
 * How players pay, with the amounts for every style so switching back keeps
 * what was entered. Missing on sessions that split the cost equally.
 */
export interface Pricing {
  /** split: court fee and shuttles shared equally; perGame: a court fee plus a fee per game; flat: one fee, unlimited games. */
  style: PricingStyle;
  /** Per game: each player's court fee, paid once. */
  entry: number;
  /** Per game: what each player pays for each game they play. */
  perGame: number;
  /** Flat: what each player pays, however many games. */
  flat: number;
}

export interface Game {
  id: string;
  /** Game number within the session, in start order (missing on older games). */
  number?: number;
  court: number;
  teamA: Pair;
  teamB: Pair;
  startedAt: number;
  endedAt?: number;
  /** New shuttlecocks opened during this game (shuttles are reused until worn out). */
  shuttles: number;
  /** Shuttle type opened in this game; missing on older games (first type). */
  shuttleType?: string;
  swap?: GameSwap;
  /** Winning team; missing if not recorded. */
  winner?: "A" | "B";
  /**
   * Points for teamA and teamB, if entered (optional). The team ahead is the
   * winner, except in a game with no result or out of hours, where it's the
   * score when it stopped.
   */
  score?: [number, number];
  /** Ended without a winner because the court booking ran out. */
  outOfHours?: boolean;
  /** Started from a set game (four players who asked to play together). */
  set?: boolean;
  /** A set game marked practice: one game that isn't ranked. */
  practice?: boolean;
  /** A rank-up match's games: the set game's id, shared by its best of 3. */
  series?: string;
  /** Set games: each player's skill level when it started, to judge moving up. */
  skills?: Record<string, Skill>;
  /** Winners of the previous game on this court, who stayed on and split up. */
  stayed?: Pair;
}

/**
 * Four players who asked to play together, with their teams. They are held
 * out of other games until all four are free, then play next.
 */
export interface SetGame {
  id: string;
  teamA: Pair;
  teamB: Pair;
  createdAt: number;
  /**
   * The game that was next when this set became ready has started, so the
   * set plays next. Until then it waits behind that game.
   */
  due?: boolean;
  /**
   * A rank-up match: a best of 3 with these teams. It stays queued after each
   * game until a team has won 2, and only these games count toward moving up.
   */
  rankUp?: boolean;
  /** One practice game that isn't ranked. Neither flag: one ranked game. */
  practice?: boolean;
}

/** What a set game is for: moving up (best of 3), one ranked game, or practice. */
export type SetGameKind = "rankUp" | "ranked" | "practice";

/** The phone check-in link for a session, while it is open. */
export interface RemoteCheckin {
  /** In the link players open. */
  code: string;
  /** Secret the iPad uses to update the check-in and see who checked in. */
  key: string;
  /** Four digits players enter before they can check in. */
  pin: string;
  /** Phone check-ins already dealt with: checked in, added or dismissed. */
  handled: string[];
}

/** A named date range for stats, e.g. Season 1 from September to November. */
export interface Season {
  id: string;
  name: string;
  /** First day, YYYY-MM-DD. */
  from: string;
  /** Last day, YYYY-MM-DD, included. */
  to: string;
}

/** A game booked for later; the session starts by itself at `start` and counts down to `end`. */
export interface ScheduledGame {
  id: string;
  /** Epoch ms. */
  start: number;
  end: number;
}

export interface Session {
  id: string;
  date: string;
  courtCount: number;
  /** Total court fee: courts × hours × rate when courtBooking is set. */
  courtFee: number;
  /** Missing on older sessions, where the court fee was entered as a total. */
  courtBooking?: CourtBooking;
  /** Price per shuttle on sessions from before shuttle types; see shuttleTypes. */
  shuttlePrice: number;
  /** Manual adjustment on sessions from before shuttle types; see ShuttleType.extra. */
  extraShuttles: number;
  /** How players pay; missing means the cost is split equally. */
  pricing?: Pricing;
  /** Shuttle types with their prices. Missing on older sessions, which use shuttlePrice. */
  shuttleTypes?: ShuttleType[];
  /**
   * Courts playing winners stay: after a game with a winner, the losers go to
   * the queue and the two winners stay on, split up, each with a player from
   * the queue.
   */
  winnersStay?: number[];
  /** Winners-stay courts where the winners stay together as a team (beat the winners) instead of splitting up. */
  winnersTogether?: number[];
  /**
   * Even out skill when picking and splitting games (on unless false). Off,
   * games only look at fresh partners and new people, then mixed pairs.
   */
  skillMatch?: boolean;
  /**
   * Partner a player with no wins in their last 5 games (last 3 months) with
   * the player on the best win streak, within the next four (on unless false).
   */
  helpStruggling?: boolean;
  /** Default shuttle type; new games start with it. */
  shuttleTypeId?: string;
  attendees: Attendee[];
  queue: string[];
  /** Game id currently on each court, index = court number - 1. */
  courts: (string | null)[];
  games: Game[];
  /** Players moved by hand since the last game started; auto-swap is paused while set. */
  locked?: string[];
  /** Teams for the next game set by hand; used while they are still the first four in the queue. */
  nextTeams?: { teamA: Pair; teamB: Pair };
  /** Set games waiting to be played, oldest first. */
  setGames?: SetGame[];
  /** Booked court time, counted down once the session is started. */
  timer?: { startedAt: number; minutes: number };
  /** Players can check in on their phones while this is set. */
  remote?: RemoteCheckin;
  status: "open" | "closed";
  /** The scheduled game this session was started from, if any. */
  scheduled?: { start: number; end: number };
}
