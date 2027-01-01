"use client";

import { useId, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { MAX_OFFER_LABEL_LENGTH } from "@/lib/mock-draft/offer-label";
import { offerBoard, withdrawBoard, type OfferResult } from "./mock-draft-offer-actions";

/**
 * "Offer this board in mock drafts" (design spec section 18.5). The page draws
 * it only for a member with mock_draft.publish_board.
 */
export function MockDraftOfferPanel({
  boardId,
  boardName,
  initialLabel,
  defaultLabel,
}: {
  boardId: string;
  boardName: string;
  /** The public name of the current offer, or null when the board is not offered. */
  initialLabel: string | null;
  defaultLabel: string;
}) {
  const switchId = useId();
  const nameId = useId();
  const helpId = useId();
  const statusId = useId();
  const switchRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const [offered, setOffered] = useState(initialLabel !== null);
  const [savedLabel, setSavedLabel] = useState(initialLabel);
  const [label, setLabel] = useState(initialLabel ?? defaultLabel);
  const [status, setStatus] = useState("");
  const [nameRefused, setNameRefused] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (request: () => Promise<OfferResult>, done: string, next: boolean) => {
    const before = offered;
    const sent = label;
    setOffered(next);
    setNameRefused(false);
    // Cleared first, so the same message twice is announced twice.
    setStatus("");
    startTransition(async () => {
      let result: OfferResult;
      try {
        result = await request();
      } catch (err) {
        unstable_rethrow(err);
        result = {
          ok: false,
          error: "We could not confirm that change. Reload this page to see the current setting.",
        };
      }
      setSavingName(false);
      if (!result.ok) {
        if (result.removed) {
          // Save name goes with the offer, so focus moves before it does.
          if (document.activeElement === saveRef.current) switchRef.current?.focus();
          setSavedLabel(null);
          setOffered(false);
        } else {
          setOffered(before);
        }
        setNameRefused(result.field === "name");
        setStatus(result.error);
        return;
      }
      setSavedLabel(result.label);
      // Anything typed while this was saving stays.
      const saved = result.label;
      if (saved !== null) setLabel((now) => (now === sent ? saved : now));
      setStatus(`${done} Board: ${boardName}.`);
    });
  };

  const toggle = () => {
    if (pending) return;
    if (offered) {
      run(() => withdrawBoard(boardId), "This board is no longer offered.", false);
    } else {
      run(() => offerBoard(boardId, label), "This board is offered in mock drafts.", true);
    }
  };

  const renamed = offered && savedLabel !== null && label !== savedLabel;
  const saveName = () => {
    if (pending || !renamed) return;
    setSavingName(true);
    run(() => offerBoard(boardId, label), "Name saved.", true);
  };

  return (
    <aside aria-label="Mock drafts" className="border-t border-line pt-4">
      <div className="flex items-start gap-3">
        <ClipboardList aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              id={switchId}
              ref={switchRef}
              type="button"
              role="switch"
              aria-checked={offered}
              aria-describedby={helpId}
              // Not `disabled`, which would drop focus while it saves.
              aria-disabled={pending}
              onClick={toggle}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center border border-line before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-[''] ${
                offered ? "bg-violet" : "bg-ground"
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 transform ${
                  offered ? "translate-x-6 bg-on-violet" : "translate-x-1 bg-ink"
                }`}
              />
            </button>
            <label htmlFor={switchId} className="text-base font-bold text-ink">
              Offer this board in mock drafts
            </label>
          </div>
          <p id={helpId} className="text-sm text-ink-muted">
            Everyone drafting can use a copy. Rooms that already use it keep their copy if you turn
            this off.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 sm:max-w-sm">
              <label htmlFor={nameId} className="ss-field-label">
                Name people see
              </label>
              <input
                id={nameId}
                type="text"
                value={label}
                maxLength={MAX_OFFER_LABEL_LENGTH}
                aria-invalid={nameRefused || undefined}
                aria-describedby={nameRefused ? statusId : undefined}
                onChange={(e) => {
                  setLabel(e.target.value);
                  if (nameRefused) {
                    setNameRefused(false);
                    setStatus("");
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveName();
                }}
                className="ss-field w-full"
              />
            </div>
            {/* Drawn for as long as the board is offered, so focus is not lost
                when a save leaves nothing to save. */}
            {offered && (
              <button
                ref={saveRef}
                type="button"
                onClick={saveName}
                aria-disabled={pending || !renamed}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                {savingName && pending ? "Saving" : "Save name"}
              </button>
            )}
          </div>
          <p id={statusId} role="status" className="text-sm text-ink-muted">
            {status}
          </p>
        </div>
      </div>
    </aside>
  );
}
