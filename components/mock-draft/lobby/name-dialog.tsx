"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { cleanPublicName } from "@/lib/public-name";
import { AnnouncerOutlet, useRoomAnnouncer } from "../room-announcer";

/**
 * Asks a member with no display name for one before they take a team (design
 * spec 4). The lobby sends the name with the claim and hands back any refusal.
 */

export const NAME_MISSING = "Enter a name.";
export const NAME_BLOCKED = "That name cannot be used. Try another.";

export interface NameDialogProps {
  /** The team being taken. Null keeps the dialog closed. */
  seat: number | null;
  onClose: () => void;
  onSubmit: (name: string) => void;
  /** True while the claim is being sent. */
  busy?: boolean;
  /** Why the last try failed, in words. */
  error?: string | null;
}

export function NameDialog({ seat, onClose, onSubmit, busy = false, error = null }: NameDialogProps) {
  const id = useId();
  const announcer = useRoomAnnouncer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [missing, setMissing] = useState(false);
  const shown = missing ? NAME_MISSING : error;

  // A message from the last time does not open with the next one.
  useEffect(() => setMissing(false), [seat]);

  useEffect(() => {
    if (!error) return;
    inputRef.current?.focus();
    announcer.polite(error);
  }, [error, announcer]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    // The server's rule, so a name of hidden characters is refused here in words.
    const typed = cleanPublicName(name);
    if (!typed) {
      setMissing(true);
      inputRef.current?.focus();
      announcer.polite(NAME_MISSING);
      return;
    }
    setMissing(false);
    onSubmit(typed);
  };

  return (
    <SlideUpDialog
      open={seat !== null}
      onClose={onClose}
      label="Choose a name"
      title="Choose a name"
      desktopPlacement="center"
    >
      <AnnouncerOutlet />
      <p id={`${id}-help`} className="text-sm text-ink-muted">
        Other people in the room see this.
      </p>
      <form noValidate onSubmit={submit} className="mt-4 space-y-3">
        <div>
          <label className="ss-field-label" htmlFor={`${id}-name`}>
            Your name
          </label>
          <input
            ref={inputRef}
            id={`${id}-name`}
            type="text"
            className="ss-field"
            maxLength={30}
            autoComplete="nickname"
            value={name}
            aria-invalid={shown ? true : undefined}
            aria-describedby={shown ? `${id}-error ${id}-help` : `${id}-help`}
            onChange={(event) => {
              setName(event.target.value);
              setMissing(false);
            }}
          />
          {shown && (
            <p id={`${id}-error`} className="mt-1 text-sm text-flare-ink">
              {shown}
            </p>
          )}
        </div>
        <button type="submit" className="ss-btn ss-btn-lamp w-full" aria-disabled={busy ? true : undefined}>
          {busy ? "Saving" : `Save and take team ${seat ?? ""}`}
        </button>
      </form>
    </SlideUpDialog>
  );
}
