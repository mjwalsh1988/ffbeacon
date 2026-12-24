"use client";

/**
 * Where the result of every membership action is written. It stays mounted while
 * the page refreshes, and focus moves to it, so the result is read once and the
 * reader keeps a place after the control they pressed is gone. It is no live
 * region: with focus on it, that would read it twice. The status sentence below
 * it is only right once the refresh is done, so focus never goes there.
 */

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const Announce = createContext<(message: string) => void>(() => {});

export function useMemberAnnounce() {
  return useContext(Announce);
}

export function MemberAnnouncer({ children }: { children: ReactNode }) {
  // The count makes the same message twice still move focus.
  const [note, setNote] = useState({ message: "", count: 0 });
  const noteRef = useRef<HTMLParagraphElement>(null);

  // Runs after a closing dialog has handed focus back to its opener.
  useEffect(() => {
    if (note.count > 0) noteRef.current?.focus();
  }, [note.count]);

  return (
    <Announce.Provider value={(message) => setNote((n) => ({ message, count: n.count + 1 }))}>
      <p
        ref={noteRef}
        tabIndex={-1}
        className={note.message ? "mb-6 text-base font-bold text-ink" : "sr-only"}
      >
        {note.message}
      </p>
      {children}
    </Announce.Provider>
  );
}
