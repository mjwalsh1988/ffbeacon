"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Which player or member card is open, and how to open one (design spec 0.4).
 * The cards come in as render props, so this imports neither of them.
 */

export interface CardHost {
  /** False when no player card can be drawn, so a player's name is plain text. */
  canOpenPlayer: boolean;
  openPlayer(entryId: string): void;
  openMember(key: string): void;
}

const CardHostContext = createContext<CardHost | null>(null);

const CardClosedContext = createContext(0);

/** Goes up each time a card closes, so a list can put focus right afterwards. */
export function useCardClosedCount(): number {
  return useContext(CardClosedContext);
}

/** Null with no host above, so a name can fall back to plain text. */
export function useCardHost(): CardHost | null {
  return useContext(CardHostContext);
}

export function CardHostProvider({
  children,
  canOpenPlayer = true,
  playerCard,
  memberCard,
}: {
  children: ReactNode;
  canOpenPlayer?: boolean;
  playerCard: (entryId: string, close: () => void) => ReactNode;
  memberCard: (key: string, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState<{ kind: "player" | "member"; id: string } | null>(null);
  const [closed, setClosed] = useState(0);
  const close = useCallback(() => {
    setOpen(null);
    setClosed((n) => n + 1);
  }, []);
  const host = useMemo<CardHost>(
    () => ({
      canOpenPlayer,
      openPlayer: (id) => setOpen({ kind: "player", id }),
      openMember: (id) => setOpen({ kind: "member", id }),
    }),
    [canOpenPlayer],
  );
  return (
    <CardHostContext.Provider value={host}>
      <CardClosedContext.Provider value={closed}>
        {children}
        {open?.kind === "player" && playerCard(open.id, close)}
        {open?.kind === "member" && memberCard(open.id, close)}
      </CardClosedContext.Provider>
    </CardHostContext.Provider>
  );
}
