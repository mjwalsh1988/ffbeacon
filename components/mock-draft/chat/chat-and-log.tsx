"use client";

import { useId, useRef, type ReactNode, type Ref } from "react";
import { useMedia } from "../visuals/use-media";

/**
 * The Chat view (design spec 4, section 3): the chat and the pick log, both on
 * the page at every width. The page order is chat, then log. From 1024 px they
 * stand side by side, chat on the left; under that the log follows the chat and
 * scrolls with the page. With chat off there is only the log.
 */

/** Where the two columns stand side by side. Matches the lg: classes. */
const SIDE_BY_SIDE = "(min-width: 1024px)";

const HEADING_ROW = "flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-line";
const COLUMN = "flex min-h-0 min-w-0 flex-col border-t-4 border-line-strong";
const WIDE_HEIGHT =
  "lg:h-[clamp(420px,calc(100dvh_-_var(--md-band-h,0px)_-_var(--md-links-h,0px)_-_64px),var(--md-chat-cap,760px))]";

export function ChatAndLog({
  chatEnabled,
  chat,
  log,
  headingRef,
}: {
  chatEnabled: boolean;
  chat: ReactNode;
  log: ReactNode;
  /** For a view change that moves focus to the heading. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const id = useId();
  const logHeading = useRef<HTMLHeadingElement>(null);
  const wide = useMedia(SIDE_BY_SIDE);

  if (!chatEnabled) {
    return (
      <section className="max-w-reading">
        <h2 ref={headingRef} tabIndex={-1} className="sr-only">
          Log
        </h2>
        {log}
      </section>
    );
  }

  return (
    <section className="space-y-3 room-max:mx-auto room-max:max-w-wide">
      <h2 ref={headingRef} tabIndex={-1} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Chat and log
      </h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section
          aria-labelledby={`${id}-chat`}
          className={`${COLUMN} h-[clamp(360px,calc(100dvh_-_var(--md-band-h,0px)_-_var(--tab-bar-h,0px)_-_96px),640px)] ${WIDE_HEIGHT}`}
        >
          <div className={HEADING_ROW}>
            <h3 id={`${id}-chat`} className="ss-display text-2xl text-ink">
              Chat
            </h3>
            <button
              type="button"
              className="ss-btn ss-btn-outline ss-btn-sm lg:hidden"
              onClick={() => logHeading.current?.focus()}
            >
              Go to the pick log
            </button>
          </div>
          {chat}
        </section>
        <section
          aria-labelledby={`${id}-log`}
          className={`${COLUMN} lg:border-l lg:border-l-line lg:pl-6 ${WIDE_HEIGHT}`}
        >
          <div className={HEADING_ROW}>
            <h3 id={`${id}-log`} ref={logHeading} tabIndex={-1} className="ss-display text-2xl text-ink">
              Pick log
            </h3>
          </div>
          {/* A scroller of its own only beside the chat. Under it the page scrolls. */}
          <div
            data-scroller={wide || undefined}
            role={wide ? "group" : undefined}
            aria-label={wide ? "Pick log" : undefined}
            // A scrolling region must be reachable with the keyboard.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={wide ? 0 : undefined}
            className="ss-scroll group min-h-0 flex-1 focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus lg:scroll-pt-10 lg:overflow-y-auto"
          >
            {/* Padding on the scroller itself would leave a gap over the sticky round headings. */}
            <div className="pt-2">{log}</div>
          </div>
        </section>
      </div>
    </section>
  );
}
