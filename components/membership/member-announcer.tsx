"use client";

/**
 * One live region for the whole membership page. It stays mounted while the page
 * refreshes, so a result is still read after the control that caused it is gone,
 * and focus moves to the status sentence.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export const MEMBER_STATUS_ID = "member-status";

const Announce = createContext<(message: string) => void>(() => {});

export function useMemberAnnounce() {
  return useContext(Announce);
}

export function MemberAnnouncer({ children }: { children: ReactNode }) {
  // The count makes the same message twice still move focus.
  const [note, setNote] = useState({ message: "", count: 0 });

  // Runs after a closing dialog has handed focus back to its opener.
  useEffect(() => {
    if (note.count > 0) document.getElementById(MEMBER_STATUS_ID)?.focus();
  }, [note.count]);

  return (
    <Announce.Provider value={(message) => setNote((n) => ({ message, count: n.count + 1 }))}>
      <p role="status" className={note.message ? "mb-6 text-base font-bold text-ink" : "sr-only"}>
        {note.message}
      </p>
      {children}
    </Announce.Provider>
  );
}
