"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

const CODE = /^[0-9a-z]{10}$/;
const LINK = /\/mock-draft\/([0-9a-z]{10})(?:[/?#]|$)/i;
const ERROR = "A room code is 10 letters and numbers. Check the code and try again.";

/**
 * Takes a room code, or the room link it ends, and opens that room. The address is
 * built from the code alone, so a link never decides where this goes. It only checks the shape: the room page
 * decides who may come in, so nothing is joined from here.
 */
export function JoinForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  // The same words set again change nothing, so a screen reader would say nothing.
  const [tries, setTries] = useState(0);
  // Moving to the box reads the error through its description. The alert speaks
  // only when focus is already there, so the words are heard once either way.
  const [alerted, setAlerted] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const typed = (input.current?.value ?? "").trim();
    const code = (LINK.exec(typed)?.[1] ?? typed).toLowerCase();
    if (!CODE.test(code)) {
      setError(ERROR);
      setTries((count) => count + 1);
      setAlerted(document.activeElement === input.current);
      input.current?.focus();
      return;
    }
    setError("");
    setAlerted(false);
    router.push(`/mock-draft/${code}` as Route);
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-xl">
      <label htmlFor="mock-room-code" className="ss-field-label">
        Room code
      </label>
      <div className="mt-1 flex flex-col gap-3 sm:flex-row">
        <input
          ref={input}
          id="mock-room-code"
          className="ss-field min-h-11 w-full"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "mock-room-code-error" : "mock-room-code-help"}
        />
        <button type="submit" className="ss-btn ss-btn-outline shrink-0 whitespace-nowrap">
          Join room
        </button>
      </div>
      <p id="mock-room-code-help" className="mt-2 text-sm text-ink-muted">
        Paste the room link, or type the code at the end of it.
      </p>
      <p id="mock-room-code-error" className="mt-2 text-sm font-bold text-flare-ink">
        {error}
      </p>
      <p role="alert" className="sr-only">
        {alerted && <span key={tries}>{error}</span>}
      </p>
    </form>
  );
}
