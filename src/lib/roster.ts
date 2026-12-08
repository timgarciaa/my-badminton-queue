import { createContext, useContext } from "react";
import { usePlayerMap } from "../store/useStore";
import type { Player, Skill } from "../types";

/** A player as the public stats page has them: skill level, but no gender. */
export interface PublicPlayer {
  id: string;
  name: string;
  /** Sent by servers from after skill levels went public. */
  skill?: Skill;
  skillSince?: number;
}

/** Players to show instead of this iPad's own: the public stats page's. */
export const Roster = createContext<Map<string, Player | PublicPlayer> | null>(
  null,
);

/** The players in view: the Roster given, or this iPad's. */
export function useRoster(): Map<string, Player | PublicPlayer> {
  const mine = usePlayerMap();
  return useContext(Roster) ?? mine;
}
