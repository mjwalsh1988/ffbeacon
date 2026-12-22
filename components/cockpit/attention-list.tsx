"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  LeagueQueuedBadge,
  LeagueSyncButton,
} from "@/components/league-sync-button";
import { LeagueSyncProvider, useLeagueSync } from "@/lib/league-sync-queue";
import type { AttentionItem } from "@/lib/cockpit/attention";
import type { LeagueSyncJobStatus } from "@/lib/league-bulk-sync-types";

/** Items shown before "Show all". */
export const ATTENTION_VISIBLE = 6;

const HEADING_ID = "cockpit-attention-heading";

/**
 * "Needs your attention" on the member home (CK-T431), above the league list.
 * The items and their order come from lib/cockpit/attention.ts. With no item
 * it renders nothing at all.
 *
 * THE SYNC BUTTON has its own LeagueSyncProvider, because the league table's
 * provider is inside the table. The server still allows one sync at a time, so
 * a second press from the other list is answered in words.
 *
 * FOCUS. A league that syncs leaves the list, and takes the button that had
 * focus with it. Focus then goes to this list's heading, or to the league
 * list's heading when this list is gone. A refresh that keeps the item but
 * removes its focused control (Sync swapped for Queued) puts focus on the item.
 * A pointer press outside the item means the reader moved on, so nothing is
 * pulled back. "Show all" puts focus on the first item it reveals. The provider
 * stays mounted after the last item leaves, so its "synced" announcement is
 * still spoken.
 */
export function AttentionList({
  items,
  jobStatuses,
}: {
  items: AttentionItem[];
  /** Where each league is in the reader's Sync all batch, if it is in one. */
  jobStatuses?: Record<string, LeagueSyncJobStatus>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [hasHadItems, setHasHadItems] = useState(items.length > 0);
  const listId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const justExpanded = useRef(false);
  const focusedLeague = useRef<string | null>(null);

  if (items.length > 0 && !hasHadItems) setHasHadItems(true);

  // A press on plain text leaves no relatedTarget on blur, so watch the press.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const item = (event.target as Element).closest("[data-attention-league]");
      if (
        item?.getAttribute("data-attention-league") !== focusedLeague.current
      ) {
        focusedLeague.current = null;
      }
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  useEffect(() => {
    const id = focusedLeague.current;
    if (!id) return;
    const index = items.findIndex((item) => item.sleeperLeagueId === id);
    if (index < 0) focusedLeague.current = null;
    // Only when the removed control or item took focus with it.
    if (document.activeElement && document.activeElement !== document.body) {
      return;
    }
    if (index >= 0) {
      (listRef.current?.children[index] as HTMLElement | undefined)?.focus();
      return;
    }
    const target =
      headingRef.current ?? document.getElementById("leagues-heading");
    if (!target) return;
    target.setAttribute("tabindex", "-1");
    target.focus();
  }, [items, jobStatuses]);

  useEffect(() => {
    if (!justExpanded.current) return;
    justExpanded.current = false;
    (
      listRef.current?.children[ATTENTION_VISIBLE] as HTMLElement | undefined
    )?.focus();
  }, [expanded]);

  if (items.length === 0 && !hasHadItems) return null;

  return (
    <LeagueSyncProvider>
      {items.length > 0 && (
        <section aria-labelledby={HEADING_ID}>
          <h2
            id={HEADING_ID}
            ref={headingRef}
            tabIndex={-1}
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Needs your attention
          </h2>
          <ol
            id={listId}
            ref={listRef}
            role="list"
            className="ss-rule-section mt-4"
          >
            {items.map((item, index) => (
              <li
                key={item.sleeperLeagueId}
                hidden={!expanded && index >= ATTENTION_VISIBLE}
                className="ss-rule-row focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                tabIndex={-1}
                data-attention-league={item.sleeperLeagueId}
                onFocus={() => {
                  focusedLeague.current = item.sleeperLeagueId;
                }}
                onBlur={(event) => {
                  // Focus that moved somewhere else was not lost.
                  if (event.relatedTarget) focusedLeague.current = null;
                }}
              >
                <div className="flex flex-col items-start gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <p className="ss-tag max-w-full break-words leading-snug">
                      {item.leagueName}
                    </p>
                    <p className="mt-2 text-base font-bold text-ink">
                      {item.sentence}
                    </p>
                    <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">
                      {item.detail}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {item.kind === "unchecked" ? (
                      <SyncAction
                        sleeperLeagueId={item.sleeperLeagueId}
                        leagueName={item.leagueName}
                        jobStatus={jobStatuses?.[item.sleeperLeagueId]}
                        items={items}
                        hadFocus={() =>
                          focusedLeague.current === item.sleeperLeagueId
                        }
                      />
                    ) : (
                      <Link
                        href={item.href as Route}
                        // A prefetch runs the page's metadata, which can start a league sync.
                        prefetch={false}
                        className="ss-btn ss-btn-sm ss-btn-outline inline-flex min-h-11 items-center"
                      >
                        {item.actionLabel}
                        <span className="sr-only">, {item.leagueName}</span>
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {items.length > ATTENTION_VISIBLE && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => {
                justExpanded.current = !expanded;
                setExpanded(!expanded);
              }}
              className="ss-btn ss-btn-sm ss-btn-outline mt-3 min-h-11"
            >
              {expanded
                ? "Show fewer"
                : `Show all ${items.length} items that need attention`}
            </button>
          )}
        </section>
      )}
    </LeagueSyncProvider>
  );
}

/** The league table's Sync control, with the same queued and synced states. */
function SyncAction({
  sleeperLeagueId,
  leagueName,
  jobStatus,
  items,
  hadFocus,
}: {
  sleeperLeagueId: string;
  leagueName: string;
  jobStatus: LeagueSyncJobStatus | undefined;
  /** The server's list. A new one after a sync means the refresh finished. */
  items: AttentionItem[];
  /** Whether focus was in this item, so on the button that is about to go. */
  hadFocus: () => boolean;
}) {
  const sync = useLeagueSync(sleeperLeagueId);
  const syncedRef = useRef<HTMLParagraphElement>(null);

  const [itemsAtSuccess, setItemsAtSuccess] = useState<AttentionItem[] | null>(
    null,
  );
  if (sync.didSucceed && !itemsAtSuccess) setItemsAtSuccess(items);
  // Still here with a new list: the league really has no standing.
  const refreshed = itemsAtSuccess !== null && itemsAtSuccess !== items;

  // The sentence replaces the button, so it takes the button's focus.
  useEffect(() => {
    if (sync.didSucceed && hadFocus()) syncedRef.current?.focus();
    // Once, when the sync succeeds. hadFocus is read at that moment only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.didSucceed]);

  if (jobStatus === "pending" || jobStatus === "processing") {
    return <LeagueQueuedBadge leagueName={leagueName} phase={jobStatus} />;
  }
  if (sync.didSucceed) {
    return (
      <p
        ref={syncedRef}
        tabIndex={-1}
        // Speaks the change of sentence without moving focus again.
        aria-live="polite"
        className="max-w-[16rem] text-[15px] leading-snug text-ink-muted"
      >
        {refreshed
          ? "Synced. Nothing to project here yet, usually because the season is over or the schedule is not out."
          : "Synced. Refreshing your standing."}
      </p>
    );
  }
  return (
    <LeagueSyncButton
      sleeperLeagueId={sleeperLeagueId}
      leagueName={leagueName}
      // The shared button shrinks on desktop; here it stays a 44 px target.
      className="[&_button]:!h-11 [&_button]:min-w-11"
    />
  );
}
