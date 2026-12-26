"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RunPayload } from "@/lib/ranking-boards/run-payload";
import { Wizard } from "./wizard";
import { Runner } from "./runner";
import { claimGuestBoardAction } from "./actions";
import { GetPlusLink } from "@/components/membership/get-plus-link";
import type { WizardBoard, WizardFormat, WizardLimits, WizardSource } from "./types";

const CLAIMED_STORAGE_KEY = "ffbeacon.ranker.claimed";
/** A held message older than this belongs to a load that never happened. */
const CLAIMED_MAX_AGE_MS = 60_000;

/**
 * Beacon Ranker's two screens: the setup wizard, and the run. A run in
 * progress (the reader's latest, or the board named in ?board=) opens straight
 * into the run, so "come back later" means exactly that.
 *
 * Focus moves to the run's first heading when a run starts, and back to the
 * wizard's first step when the reader starts over.
 */
export function RankerApp({
  initialPayload,
  signedIn,
  formats,
  sources,
  defaultSourceSlug,
  defaultFormatSlug,
  limits,
  boards,
  presetBoardId,
  hasGuestBoard,
  claim,
  guestBoardName = null,
  publishedFormatSlugs,
}: {
  initialPayload: RunPayload | null;
  signedIn: boolean;
  formats: WizardFormat[];
  sources: WizardSource[];
  defaultSourceSlug: string | null;
  defaultFormatSlug: string;
  limits: WizardLimits;
  boards: WizardBoard[];
  presetBoardId: string | null;
  hasGuestBoard: boolean;
  /** ?claim=1 with a signed-in reader and a guest cookie. */
  claim: boolean;
  /** The guest board a signed-in reader can still keep, when there is one. */
  guestBoardName?: string | null;
  /** Formats whose community board is published, for the finished run's link. */
  publishedFormatSlugs: string[];
}) {
  const [payload, setPayload] = useState<RunPayload | null>(initialPayload);
  const [claimMessage, setClaimMessage] = useState("");
  const [claimFailed, setClaimFailed] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [plusOffer, setPlusOffer] = useState(false);
  // A claim link claims by itself, so its button appears only after a failure,
  // and then stays through each retry.
  const [retryOffered, setRetryOffered] = useState(false);
  const claimRunning = useRef(false);
  const startRef = useRef<HTMLDivElement>(null);
  const claimed = useRef(false);
  const claimFailedBefore = useRef(false);

  // The message held over the page load below, said once on the page it loads.
  useEffect(() => {
    try {
      const held = window.sessionStorage.getItem(CLAIMED_STORAGE_KEY);
      if (!held) return;
      window.sessionStorage.removeItem(CLAIMED_STORAGE_KEY);
      // A load that was stopped leaves the message behind, so it is said only
      // on its own board and only soon after.
      const { boardId, at, message } = JSON.parse(held);
      if (boardId !== presetBoardId || !(Date.now() - at < CLAIMED_MAX_AGE_MS)) return;
      setClaimMessage(message);
    } catch {
      // Storage can be blocked. There is then no held message to show.
    }
    // Once, on mount: the message was held for the page as it loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Carry the guest board into the account, then load the page on the claimed
  // board. A full load: a client navigation to the same path was fetched and
  // not shown.
  const claimGuestBoard = useCallback(async () => {
    if (claimRunning.current) return;
    claimRunning.current = true;
    setClaiming(true);
    setClaimFailed(false);
    setPlusOffer(false);
    setClaimMessage("Saving your board.");
    let result: Awaited<ReturnType<typeof claimGuestBoardAction>>;
    try {
      result = await claimGuestBoardAction();
    } catch {
      // The call may not have reached us. The server copies the guest board
      // before it removes it, so nothing is lost either way.
      result = {
        ok: false,
        error: "Could not save your board to your account. Your guest board has not been lost. Try again.",
      };
    }
    if (!result.ok) {
      claimFailedBefore.current = true;
      claimRunning.current = false;
      setClaiming(false);
      setRetryOffered(true);
      setClaimFailed(true);
      setClaimMessage(result.error);
      setPlusOffer(Boolean(result.plusOffer));
      return;
    }
    if (result.boardId) {
      try {
        window.sessionStorage.setItem(
          CLAIMED_STORAGE_KEY,
          JSON.stringify({
            boardId: result.boardId,
            at: Date.now(),
            message: "Your guest board is now saved to your account.",
          }),
        );
      } catch {
        // Storage can be blocked. The board still opens.
      }
      window.location.replace(`/tools/custom-rankings?board=${result.boardId}`);
    } else if (claimFailedBefore.current) {
      // The earlier try may have saved it, and a finished run opens nothing
      // here, so the reader is taken to where their boards are listed.
      setClaimMessage("There is no guest board left to copy. Opening My Rankings.");
      window.location.replace("/my-beacon/rankings");
    } else {
      window.location.replace("/tools/custom-rankings");
    }
  }, []);

  // The sign-in hand-off: a claim link claims once, without a press.
  useEffect(() => {
    if (!claim || claimed.current) return;
    claimed.current = true;
    void claimGuestBoard();
  }, [claim, claimGuestBoard]);

  // The reader kept the board they edited: load the setup for that board, and
  // say what happened once it is there.
  const keptEditedBoard = (boardId: string) => {
    try {
      window.sessionStorage.setItem(
        CLAIMED_STORAGE_KEY,
        JSON.stringify({
          boardId,
          at: Date.now(),
          message: "Your edited board is kept. Set up a new run below to keep ranking it.",
        }),
      );
    } catch {
      // Storage can be blocked. The setup still opens on the board.
    }
    window.location.replace(`/tools/custom-rankings?board=${boardId}`);
  };

  // Only on a CHANGE of screen, never on first load: a page should not move
  // focus on its own before the reader has done anything.
  const firstPayload = useRef(true);
  useEffect(() => {
    if (firstPayload.current) {
      firstPayload.current = false;
      return;
    }
    startRef.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [payload]);

  const communityHref =
    payload && publishedFormatSlugs.includes(payload.setup.meta.formatSlug)
      ? `/rankings/community?format=${payload.setup.meta.formatSlug}`
      : null;

  return (
    <div ref={startRef}>
      <p
        role="status"
        className={
          claimMessage
            ? `mb-4 text-sm ${claimFailed ? "text-signal-danger" : claiming ? "text-ink" : "text-signal-success"}`
            : "sr-only"
        }
      >
        {claimMessage}
      </p>
      {plusOffer && <GetPlusLink className="mb-6" />}
      {/* The page could not name the guest board, so the button below is not
          there to try again with. */}
      {retryOffered && !guestBoardName && (
        <button
          type="button"
          onClick={() => void claimGuestBoard()}
          aria-disabled={claiming}
          className="ss-btn ss-btn-violet mb-6"
        >
          Try again
        </button>
      )}
      {guestBoardName && (!claim || retryOffered) && (
        <div className="mb-6 space-y-3 border-b border-line pb-4">
          <p className="text-sm text-ink">
            This browser has a guest board named {guestBoardName}. Keep it only if it is yours.
          </p>
          <button
            type="button"
            onClick={() => void claimGuestBoard()}
            aria-disabled={claiming}
            className="ss-btn ss-btn-violet"
          >
            Keep the board you built as a guest
          </button>
        </div>
      )}
      {payload ? (
        <Runner
          key={`${payload.ref.kind}:${payload.ref.kind === "board" ? payload.ref.boardId : "guest"}`}
          payload={payload}
          onRestart={() => setPayload(null)}
          onKeptEditedBoard={keptEditedBoard}
          communityHref={communityHref}
        />
      ) : (
        <Wizard
          signedIn={signedIn}
          formats={formats}
          sources={sources}
          defaultSourceSlug={defaultSourceSlug}
          defaultFormatSlug={defaultFormatSlug}
          limits={limits}
          boards={boards}
          presetBoardId={presetBoardId}
          hasGuestBoard={hasGuestBoard}
          onStarted={setPayload}
        />
      )}
    </div>
  );
}
