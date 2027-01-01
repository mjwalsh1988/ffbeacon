"use client";

/**
 * Copy a generated share image to the clipboard AS AN IMAGE.
 *
 * Used by every surface that generates one: the matchup scoreboard under
 * /leagues/[id]/matchups, and the team card on the league's Teams tab. The
 * caller supplies the image URL and a sentence describing what is on it; nothing
 * in here knows or cares which card it is copying.
 *
 * WHY THIS IS NOT JUST ANOTHER CopyLinkButton
 *   Copying a link is the cheap version of sharing a scoreboard, and it is a
 *   worse one: the recipient has to open it, and half the places people paste
 *   these (a text message, a Discord attachment field, a Slack comment box)
 *   render a pasted PNG inline and a pasted URL as a blue word. Writing the
 *   actual bytes puts the picture in the conversation instead of a promise of
 *   one. `CopyLinkButton` still sits beside this for the URL, because a link is
 *   what somebody wants when they mean "go and look at this page".
 *
 * THE ORDER OF ATTEMPTS, AND WHY IT ENDS WHERE IT DOES
 *   1. `navigator.clipboard.write` with an `image/png` ClipboardItem. Chrome,
 *      Edge and Safari support this; Firefox does not (async clipboard writes
 *      are limited to text there), and neither does any insecure context.
 *   2. `navigator.clipboard.writeText` with the image URL. A recipient still
 *      gets the picture, one click later, and every browser can do this.
 *   3. A hidden input, selected, with "press Ctrl+C" said out loud. The floor.
 *   With linkFallback false, for a picture only some people may open, steps 2
 *   and 3 are skipped and the button says the picture was not copied.
 *   Each step down is ANNOUNCED as what it is, never presented as the thing
 *   that was asked for. A button that says "copied" after copying something
 *   else is a button that gets a blank message pasted into a group chat.
 *
 * THE PROMISE GOES INSIDE THE ClipboardItem, and that is not a style choice.
 * A clipboard write has to happen inside the gesture that triggered it, and
 * Safari treats an `await` before the write as the end of that gesture. Handing
 * the constructor a pending promise is the documented way to keep it: the write
 * is issued immediately and the bytes arrive late. Chrome accepts both forms, so
 * the promise form is the one that works everywhere, with a resolved-blob retry
 * behind it for any engine that rejects a pending one.
 *
 * NOTHING HERE IS SAID ONLY BY THE GLYPH, AND NO STATE IS SILENT. The status is
 * a word in the button and a sentence in a polite live region, so every outcome,
 * both fallbacks included, reaches a screen reader in full. That includes the
 * WAIT: the accessible name is a static aria-label, so the visible text changing
 * to "Building image" announces nothing on its own, and a cold render of the
 * card is a real few seconds of somebody pressing a button and hearing nothing.
 * "Building the image" goes into the live region for that reason, and the
 * outcome follows as a second polite message, which is the normal pattern rather
 * than a double announcement.
 */

import { useEffect, useRef, useState } from "react";
import { currentSection, trackEvent } from "@/lib/analytics";
import { fetchPicture } from "@/lib/picture-description";

/**
 * How long to wait for the card before giving up on the image and offering the
 * link instead.
 *
 * Without it a hung request leaves `status` at "working" forever: the click
 * guard swallows every retry and no announcement ever fires, so the button is
 * dead and says nothing about it. A cold satori render of a full lineup takes a
 * few seconds, so this is generous rather than tight.
 */
const IMAGE_TIMEOUT_MS = 20_000;

/**
 * A clipboard write can stay unsettled for good (a permission prompt nobody
 * answers, a window that lost focus), so every one has a limit too. The picture
 * write gets the picture's own time and a little more.
 */
const WRITE_TIMEOUT_MS = IMAGE_TIMEOUT_MS + 5_000;
const RETRY_TIMEOUT_MS = 5_000;

function within(work: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the clipboard did not answer")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

type Status =
  | "idle"
  | "working"
  | "copied-image"
  | "copied-link"
  | "manual"
  | "failed";

export function CopyImageButton({
  imageHref,
  description,
  label = "Copy image",
  ariaLabel,
  size = "md",
  linkFallback = true,
  prewarm: drawEarly = true,
}: {
  /** Path to the share image route. Resolved against the origin on click. */
  imageHref: string;
  /**
   * What is on the picture, in a sentence. Announced alongside the
   * confirmation, so a reader who cannot see the image they just copied still
   * knows what it says. A picture is the one thing a reader cannot check for
   * themselves after the fact. When the route names what it drew
   * (lib/picture-description.ts), its words are said instead of these.
   */
  description: string;
  label?: string;
  ariaLabel: string;
  /**
   * "sm" tightens the padding and the type for a row that is already crowded,
   * such as the team card header where three controls share the strip. Both
   * sizes keep the project's 44px minimum tap target.
   */
  size?: "sm" | "md";
  /** False when the picture's address must never be copied or shown. */
  linkFallback?: boolean;
  /** False for a picture that is drawn anew each time, so only a press draws it. */
  prewarm?: boolean;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [resolvedUrl, setResolvedUrl] = useState("");
  /** The route's own description of the picture last fetched, when it sent one. */
  const [drawn, setDrawn] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const prewarmedRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setResolvedUrl(
      imageHref.startsWith("http")
        ? imageHref
        : `${window.location.origin}${imageHref.startsWith("/") ? imageHref : `/${imageHref}`}`,
    );
  }, [imageHref]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // The fallback field only exists in the manual state, so focus moves into it
  // once React has rendered it.
  useEffect(() => {
    if (status !== "manual") return;
    fallbackInputRef.current?.focus({ preventScroll: true });
    fallbackInputRef.current?.select();
  }, [status]);

  // Rendering the card is the slow half of copying it, and it only has to
  // happen once per (league, week, roster): the routes cache at the edge. Starting it the moment somebody reaches for the button usually means
  // the bytes are already sitting there when they press it.
  const prewarm = () => {
    if (!drawEarly || prewarmedRef.current || !resolvedUrl) return;
    prewarmedRef.current = true;
    const img = new window.Image();
    img.decoding = "async";
    img.src = resolvedUrl;
  };

  const settle = (next: Status) => {
    // Counted as what was actually copied, so a Firefox fallback to the link
    // is not reported as an image share.
    if (next === "copied-image" || next === "copied-link") {
      trackEvent("share", {
        method: next === "copied-image" ? "copy_image" : "copy_link",
        content_type: currentSection(),
      });
    }
    setStatus(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (next !== "manual") {
      timerRef.current = setTimeout(() => setStatus("idle"), 4000);
    }
  };

  const copyTextFallback = async (): Promise<void> => {
    if (!linkFallback) {
      settle("failed");
      return;
    }

    try {
      await within(navigator.clipboard.writeText(resolvedUrl), RETRY_TIMEOUT_MS);
      settle("copied-link");
      return;
    } catch {
      // Fall through to the selection floor below.
    }

    // The state renders the field and an effect moves focus into it. See the
    // header of components/copy-link-button.tsx for why the field only exists
    // once a copy has failed.
    settle("manual");
  };

  const handleClick = async () => {
    if (!resolvedUrl || status === "working") return;
    prewarm();
    setStatus("working");
    setDrawn(null);

    const canWriteImage =
      typeof window !== "undefined" &&
      typeof window.ClipboardItem !== "undefined" &&
      typeof navigator.clipboard?.write === "function";

    if (!canWriteImage) {
      await copyTextFallback();
      return;
    }

    // Started inside the gesture, awaited inside the ClipboardItem. See the
    // header for why the order matters.
    const blobPromise = fetchPicture(resolvedUrl, IMAGE_TIMEOUT_MS).then((picture) => {
      setDrawn(picture.description);
      return picture.blob;
    });
    // A clipboard that never reads the bytes must not leave a failure unhandled.
    blobPromise.catch(() => {});

    try {
      await within(
        navigator.clipboard.write([new window.ClipboardItem({ "image/png": blobPromise })]),
        WRITE_TIMEOUT_MS,
      );
      settle("copied-image");
      return;
    } catch {
      // Some engines reject a pending promise in a ClipboardItem outright. The
      // bytes are already in flight, so one retry with the resolved blob costs
      // nothing and rescues those.
    }

    try {
      const blob = await blobPromise;
      await within(
        navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]),
        RETRY_TIMEOUT_MS,
      );
      settle("copied-image");
      return;
    } catch {
      // The image itself may never have arrived, so the link is the honest
      // remaining offer.
    }

    await copyTextFallback();
  };

  const visibleLabel =
    status === "working"
      ? "Building image"
      : status === "copied-image"
        ? "Image copied"
        : status === "copied-link"
          ? "Link copied"
          : status === "manual"
            ? "Press Ctrl+C"
            : status === "failed"
              ? linkFallback
                ? "Copy failed"
                : "Picture not copied"
              : label;

  const shown = drawn ?? description;
  const announcement =
    status === "working"
      ? "Building the image."
      : status === "copied-image"
        ? `Image copied to the clipboard. ${shown}`
        : status === "copied-link"
          ? `The image could not be copied on this browser, so its link was copied instead. ${shown}`
          : status === "manual"
            ? "Clipboard access was refused. The image link is selected in the field below. Press Control C to copy it."
            : status === "failed"
              ? linkFallback
                ? "The image could not be copied, and neither could its link. Open the image link beside this one and save the picture instead."
                : "The picture could not be copied. Try again, or use another browser."
              : "";

  const confirmed = status === "copied-image" || status === "copied-link";
  const manual = status === "manual";

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        onPointerEnter={prewarm}
        onFocus={prewarm}
        aria-label={ariaLabel}
        aria-busy={status === "working"}
        className={`inline-flex min-h-11 items-center justify-center gap-2 border font-semibold hover:bg-wash ${
          size === "sm" ? "px-2 py-2 text-xs" : "px-3 py-2 text-sm"
        } ${
          confirmed
            ? "border-line bg-ink text-ground"
            : "border-line text-ink"
        }`}
      >
        {confirmed ? <CheckIcon /> : <ImageIcon />}
        <span>{visibleLabel}</span>
      </button>

      <span className="sr-only" aria-live="polite" role="status">
        {announcement}
      </span>

      {/* Rendered only after the clipboard has actually refused. */}
      {/* NO useId, AND NO id/htmlFor PAIR. The label WRAPS the input, which is
          the implicit association and needs no generated id at all. The explicit
          form cost a hydration mismatch: adding a `useId` to a component that
          renders inside the league shell shifted the generated id of the
          bookmark bar beside it, and React reported the tree as hydrated with
          mismatched attributes. The hint sits outside the label so it does not
          land in the accessible name. */}
      {manual && (
        <span className="flex w-full flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-ink-muted">Image link to copy</span>
            <input
              ref={fallbackInputRef}
              type="text"
              readOnly
              value={resolvedUrl}
              className="ss-field w-full"
            />
          </label>
          <span className="text-xs text-ink-muted">
            Clipboard access was refused. Press Control C, or Command C, to copy
            the selected link.
          </span>
        </span>
      )}
    </>
  );
}

function ImageIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-4.35-4.35a2 2 0 0 0-2.83 0L3 21" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
