"use client";

import { useEffect, useId, useRef } from "react";
import { ImageWithFallback } from "@/components/image-with-fallback";
import { MemberName } from "@/components/member-name";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { CardLoadBlock, type CardLoad } from "./card-load";
import { useLostFocusOnClose } from "./lost-focus";
import { AnnouncerOutlet } from "./room-announcer";

/** The member card dialog (design spec 10.2). */

/** What the member card route returns. Allow-listed public fields only. */
export interface MemberCardData {
  name: string;
  badge: MemberBadge | null;
  /**
   * An address on our own site that returns the picture, or null for the initial
   * tile. Never a storage address: its path holds the account id.
   */
  avatarUrl: string | null;
  /** The month and year the account was made, in words: "March 2026". */
  memberSince: string | null;
  bio: string | null;
  /** Null for a watcher. */
  seat: number | null;
  /**
   * The person's key in this room: compare it with mutedKeys, and send it to mute or
   * unmute them. Null when the reader may not mute, or the account is gone.
   */
  memberKey: string | null;
}

export interface MemberCardProps {
  /** The name already on screen, which heads the card while it loads. */
  name: string | null;
  load: CardLoad<MemberCardData>;
  onRetry: () => void;
  onClose: () => void;
  /** The picks this seat has made, from the shell, which holds them. */
  pickCount: number;
  /** Given only to an owner or moderator looking at someone else. Opens the confirm. */
  onMute?: () => void;
  /** Given to the same people as onMute. */
  onUnmute?: () => void;
  muted?: boolean;
  /** Run when the card closes and the name that opened it is gone. */
  onFocusLost?: () => void;
}

function roomText(seat: number | null, pickCount: number): string {
  if (seat === null) return "Watching.";
  return `Team ${seat}. ${pickCount} ${pickCount === 1 ? "pick" : "picks"} so far.`;
}

const H3 = "ss-display border-b border-line pb-3 text-2xl text-ink";

export function MemberCard({
  name,
  load,
  onRetry,
  onClose,
  pickCount,
  onMute,
  onUnmute,
  muted = false,
  onFocusLost,
}: MemberCardProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const muteFocus = useRef<Element | null>(null);
  useLostFocusOnClose(onFocusLost);

  const data = load.status === "ready" ? load.data : null;
  const shownName = data?.name ?? name ?? "Member card";
  const bio = data?.bio?.trim();
  const toggle = muted ? onUnmute : onMute;
  const canToggle = data !== null && toggle !== undefined;
  const moderates = onMute !== undefined || onUnmute !== undefined;
  const avatar = data?.avatarUrl;
  // Only an address on this site is drawn.
  const avatarSrc = avatar && /^\/(?![\/\\])/.test(avatar) ? avatar : null;

  // With no way back, the button goes once it is used. Focus moves to the name.
  useEffect(() => {
    if (canToggle) return;
    const had = muteFocus.current;
    if (!had) return;
    muteFocus.current = null;
    const now = document.activeElement;
    if (!now || now === document.body || now === had) headingRef.current?.focus();
  }, [canToggle]);

  return (
    <SlideUpDialog
      open
      onClose={onClose}
      label={shownName}
      labelledBy={headingId}
      closeLabel={`Close ${shownName}`}
    >
      <AnnouncerOutlet />
      <div className="space-y-6">
        <div className="band -mx-6 -mt-6 flex flex-wrap items-center gap-4 px-6 py-5">
          {data && (
            <ImageWithFallback
              src={avatarSrc}
              alt=""
              size={96}
              loading="eager"
              className="border border-line"
              fallback={
                <span className="ss-display text-[56px] normal-case">
                  {Array.from(data.name.trim())[0]?.toUpperCase() ?? "?"}
                </span>
              }
            />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="ss-display break-words text-4xl text-ink"
            >
              <MemberName name={shownName} badge={data?.badge ?? null} />
            </h2>
            {data && (
              <p className="text-sm text-ink-muted">
                {data.memberSince
                  ? `Member since ${data.memberSince}`
                  : "Join date not available"}
              </p>
            )}
          </div>
        </div>

        <CardLoadBlock
          status={load.status}
          loadingText="Loading"
          failedText="This card did not load."
          onRetry={onRetry}
          headingRef={headingRef}
        />

        {data && (
          <>
            {bio && (
              <section>
                <h3 className={H3}>About</h3>
                <p className="mt-3 whitespace-pre-line break-words text-sm text-ink">{bio}</p>
              </section>
            )}
            <section>
              <h3 className={H3}>In this room</h3>
              <p className="mt-3 text-sm text-ink">{roomText(data.seat, pickCount)}</p>
              {muted && moderates && <p className="mt-2 text-sm text-ink-muted">Muted in this room.</p>}
            </section>
          </>
        )}

        {canToggle && (
          <button
            type="button"
            className="ss-btn ss-btn-outline ss-btn-sm"
            onFocus={(event) => {
              muteFocus.current = event.currentTarget;
            }}
            onClick={toggle}
          >
            {muted ? "Unmute in this room" : "Mute in this room"}
            <span className="sr-only">{`: ${shownName}`}</span>
          </button>
        )}
      </div>
    </SlideUpDialog>
  );
}
