"use client";

/**
 * Draft Command Bar: the control bar of the room, set under a heavy rule like a
 * broadcast control strip (it scrolls with the page, not pinned). Shows
 * league identity + status, a bold "on the clock" banner, format/values/pool
 * chips, the user's seat, and the Sync control.
 *
 * The player pool is INFERRED from the league and draft (no manual toggle): the
 * pool chip states what the room is showing, and the one-time PoolNotice modal
 * explains why.
 *
 * The sync slot empties as the draft ends. A finished draft has nothing left to
 * fetch, so the control goes away rather than sitting there dimmed forever: first
 * for a short note while the results are locked, then for nothing at all once the
 * "Final results" banner below carries the story. A reader standing ON the button
 * when that happens is carried to whatever replaced it, because the change is the
 * draft ending rather than anything they did, and focus falling to the top of the
 * document is how a room loses somebody.
 *
 * Carries the ASSERTIVE "your turn" live region (sr-only role=alert); the polite
 * sync channel lives in the SyncPanel. The on-the-clock pulse is decorative and
 * reduced-motion-safe.
 */

import { useEffect, useRef } from "react";
import { Users, Baby, Lock, Eye, ArrowLeft } from "lucide-react";
import { MASTHEAD_TITLE_SIZE } from "@/components/app-shell/masthead-card";
import type { ShapedDraftCache, PlayerPool } from "@/lib/on-the-clock/types";
import { DecisionValuesNotice } from "@/components/decision-values-notice";
import { SyncPanel } from "./sync-panel";
import { BackToOverviewLink } from "./back-to-overview-link";

function Chip({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <span
      className="ss-tag inline-flex items-center gap-1.5"
    >
      <span className="text-ink-subtle">{label}</span>
      <span className={accent ? "font-bold text-ink" : "text-ink"}>{value}</span>
    </span>
  );
}

export function CommandHeader({
  leagueName,
  viewLabel,
  draft,
  formatLabel,
  formatIsClosest,
  readerSourceName = null,
  decisionSourceName = "FF Beacon",
  pool,
  onTheClockTeam,
  onTheClockPickLabel,
  isYourTurn,
  yourSeatLabel,
  onBack,
  backHref,
  ownsPageTitle = true,
  sync,
  snapshotNotice = null,
}: {
  /** The reader's chosen source when it is not FF Beacon; null shows nothing. */
  readerSourceName?: string | null;
  /** The decision source's registry display name. Defaults to "FF Beacon". */
  decisionSourceName?: string;
  leagueName: string;
  /**
   * The view showing right now. It is named here because the switcher moved to
   * the site rail, which is collapsed to icons by default and hidden entirely
   * below lg, so without this there is nothing on the page that says which of
   * the eight views you are looking at.
   */
  viewLabel: string;
  draft: ShapedDraftCache["draft"];
  /** Auto-detected FF Beacon format label (locked; no selector). */
  formatLabel: string;
  /** True when a closest FF Beacon format was used (helper copy nuance). */
  formatIsClosest: boolean;
  /** Inferred player pool (no manual toggle; see PoolNotice for the why). */
  pool: PlayerPool;
  onTheClockTeam: string;
  onTheClockPickLabel: string;
  isYourTurn: boolean;
  yourSeatLabel: string;
  /** Leaves the room. Rendered above the title, where a way out belongs. */
  onBack?: () => void;
  /** Leaves the room by a link, in place of `onBack`. */
  backHref?: string;
  /**
   * False when the page around the room already has an h1 naming the league.
   * The bar then drops its own, and the room's headings start at h2.
   */
  ownsPageTitle?: boolean;
  /**
   * Controlled sync state, owned by the room. Null once the draft is over, in
   * either sense: complete but still locking its results, or fully in snapshot
   * mode.
   */
  sync: {
    syncing: boolean;
    manualReadyAt: number;
    autoDueAt: number | null;
    autoRefreshSeconds: number;
    autoPaused: boolean;
    autoAvailable: boolean;
    statusMessage: string;
    onSync: () => void;
  } | null;
  /**
   * Snapshot mode note (e.g. "Final results. Values locked as of ..."). When
   * set, the Sync control is hidden and this renders in its place.
   */
  snapshotNotice?: string | null;
}) {
  const snapshotMode = snapshotNotice !== null;
  // The three states of the sync slot, in the order a draft passes through them.
  const slot: "control" | "closing" | "locked" = sync
    ? "control"
    : snapshotMode
      ? "locked"
      : "closing";

  // Focus handoff as the slot empties, so a reader standing on the Sync button
  // when the draft ends is carried to what replaced it rather than dropped at the
  // top of the document.
  //
  // `slotHadFocus` is set by the focus events bubbling out of the slot (React's
  // onFocus/onBlur are focusin/focusout). Clearing it is the delicate half:
  // removing a focused element does NOT reliably fire a blur in every browser,
  // and where it does the relatedTarget is null, so treating any blur as "the
  // reader left" would throw away the one fact the handoff depends on. It is
  // cleared only when focus demonstrably lands somewhere else, and the handoff
  // then double-checks that focus really was dropped before moving anything.
  const slotHadFocus = useRef(false);
  const previousSlot = useRef(slot);
  const closingNoteRef = useRef<HTMLParagraphElement | null>(null);
  const lockedNoteRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const previous = previousSlot.current;
    previousSlot.current = slot;
    if (previous === slot || !slotHadFocus.current) return;
    // The reader has moved on under their own steam since. Leave them there.
    const active = document.activeElement;
    if (active && active !== document.body) {
      slotHadFocus.current = false;
      return;
    }
    const target = slot === "closing" ? closingNoteRef.current : lockedNoteRef.current;
    if (!target) return;
    slotHadFocus.current = false;
    target.focus({ preventScroll: true });
  }, [slot]);
  const statusWord = snapshotMode
    ? "Draft complete"
    : draft.draftStatus === "drafting"
      ? "Drafting"
      : draft.draftStatus ?? "Unknown";
  const PoolIcon = pool === "rookies" ? Baby : Users;

  return (
    <div>

      {/* Assertive channel: only the "your turn" alert speaks here. */}
      <div role="alert" aria-live="assertive" className="sr-only">
        {isYourTurn ? "You are now on the clock." : ""}
      </div>

      {/* No side padding of its own: the page column sets the gutters, so the
          title lines up with the masthead edge and the content under it. */}
      <div className="py-4 sm:py-6">
        {/* The way out, above the title it leaves. A back control belongs before
            the thing it backs out of, not below a header the reader has to
            scroll past first. */}
        {backHref ? (
          <BackToOverviewLink href={backHref} />
        ) : onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Back to leagues
          </button>
        ) : null}

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="ss-kicker">On The Clock</p>
            {/* The page title, once you are inside a room. The hero above this
                is not rendered here (see app/tools/on-the-clock/page.tsx), so
                the league name is the h1 and takes the same treatment every
                other page title on the site gets. */}
            {ownsPageTitle && (
              <h1
                className={`beacon-page-title mt-2 ${MASTHEAD_TITLE_SIZE}`}
              >
                {leagueName}
              </h1>
            )}
            <p className="mt-2 text-sm text-ink-muted">
              <span className="font-semibold text-ink">{statusWord}</span>
              <span className="mr-1.5 text-ink-subtle">,</span>
              <span>{yourSeatLabel}</span>
            </p>
            <p className="ss-tag ss-tag-ink mt-2 inline-flex items-center gap-1.5">
              <Eye aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="sr-only">Showing view: </span>
              {viewLabel}
            </p>
          </div>

          <div
            className="w-full sm:w-auto"
            onFocus={() => {
              slotHadFocus.current = true;
            }}
            onBlur={(event) => {
              // A null relatedTarget means focus went nowhere, which is what a
              // removed element looks like. Only a real destination outside this
              // slot counts as the reader having left.
              const next = event.relatedTarget as Node | null;
              if (next && !event.currentTarget.contains(next)) slotHadFocus.current = false;
            }}
          >
            {slot === "control" && sync ? (
              <SyncPanel
                syncing={sync.syncing}
                manualReadyAt={sync.manualReadyAt}
                autoDueAt={sync.autoDueAt}
                autoRefreshSeconds={sync.autoRefreshSeconds}
                autoPaused={sync.autoPaused}
                autoAvailable={sync.autoAvailable}
                statusMessage={sync.statusMessage}
                onSync={sync.onSync}
              />
            ) : slot === "closing" ? (
              <p
                ref={closingNoteRef}
                tabIndex={-1}
                role="status"
                className="w-full border-l-2 border-line pl-3 text-sm text-ink-muted sm:w-56"
              >
                Draft complete. Locking final results.
              </p>
            ) : null}
          </div>
        </div>

        {/* On-the-clock banner (broadcast strip), or the snapshot lock note. */}
        {snapshotMode ? (
          <div
            ref={lockedNoteRef}
            tabIndex={-1}
            role="status"
            className="mt-4 flex items-center gap-3 border-l-2 border-line py-2 pl-3"
          >
            <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink" />
            <p className="text-sm text-ink">
              <span className="font-semibold">Final results.</span>{" "}
              <span className="text-ink-muted">{snapshotNotice}</span>
            </p>
          </div>
        ) : (
          <div
            className={`mt-4 flex items-center gap-3 px-3 py-3 ${
              isYourTurn ? "band" : "px-0"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 ${
                isYourTurn ? "bg-lamp" : "bg-violet"
              } animate-pulse motion-reduce:animate-none`}
            />
            <p className="text-base">
              {isYourTurn ? (
                <span className="font-bold text-ink">You are on the clock. Make your pick.</span>
              ) : (
                <>
                  <span className="font-semibold text-ink">On the clock:</span>{" "}
                  <span className="text-ink-muted">
                    {onTheClockTeam} ({onTheClockPickLabel})
                  </span>
                </>
              )}
            </p>
          </div>
        )}

        {/* Locked status chips (no selectors): format is auto-detected from the
            Sleeper league; values always come from FF Beacon; the pool is
            inferred from the league type + draft rounds. */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Chip label="Format" value={formatLabel} accent />
          <Chip label="Values" value="FF Beacon" />
          <span className="ss-tag inline-flex items-center gap-1.5">
            <PoolIcon aria-hidden="true" className="h-3.5 w-3.5 text-ink-subtle" />
            <span className="text-ink-subtle">Pool</span>
            <span className="text-ink">{pool === "rookies" ? "Rookies only" : "All players"}</span>
          </span>
        </div>

        {/* Helper: where the locked format/values/pool come from. The chips above
            already name all three, so this only has to say who chose them. */}
        <p className="mt-2 text-sm text-ink-subtle">
          Detected from your Sleeper league.
          {formatIsClosest ? " Closest FF Beacon format used." : ""}
        </p>
        <DecisionValuesNotice
          decisionSourceName={decisionSourceName}
          readerSourceName={readerSourceName}
          className="mt-3"
        />
      </div>
    </div>
  );
}
