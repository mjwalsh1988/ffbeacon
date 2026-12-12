"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type BreakdownTab = {
  id: string;
  label: string;
  /** Rendered icon element (e.g. <Swords className="h-4 w-4" />). Passed as a
   * node, not a component, so it can cross the server -> client boundary. */
  icon?: ReactNode;
  content: ReactNode;
};

/**
 * WAI-ARIA tabs for the Beacon Breakdown result. Tab content is passed in as
 * rendered nodes (the server-rendered breakdown, and the client stats compare),
 * so both panels stay mounted and keep their state; only visibility toggles.
 * Automatic-activation pattern: arrow keys move focus and select in one step.
 */
export function BreakdownTabs({ tabs }: { tabs: BreakdownTab[] }) {
  const baseId = useId();
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % tabs.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    setActive(tabs[next].id);
    btnRefs.current[next]?.focus();
  };

  return (
    <div>
      {/*
        Scrolls horizontally instead of wrapping or squashing. This started as a
        two-tab bar and now carries up to six, which does not fit a 360px phone
        at a readable size. Wrapping to a second row reads as two separate
        controls; shrinking the labels loses the words. Scrolling keeps every tab
        at full size and full label, and the roving tabindex below means keyboard
        users never have to scroll it by hand: focusing a tab brings it into view.
        `scrollbar-none` is deliberate on touch, where the swipe is the
        affordance and a persistent bar would sit on top of the labels.
      */}
      <div
        role="tablist"
        aria-label="Breakdown views"
        className="flex gap-6 overflow-x-auto border-b border-line border-t-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab, i) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                btnRefs.current[i] = el;
              }}
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(tab.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`relative -mb-px flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-1 pb-3 pt-2 text-sm ${
                selected ? "font-bold text-ink" : "font-semibold text-ink-muted hover:text-ink"
              }`}
            >
              {tab.icon && (
                <span aria-hidden="true">
                  {tab.icon}
                </span>
              )}
              {tab.label}
              {/* Active-tab underline: a 3 px ink rule. */}
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 -bottom-px ${selected ? "h-[3px] bg-ink" : "h-0"}`}
              />
            </button>
          );
        })}
      </div>

      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${baseId}-panel-${tab.id}`}
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={tab.id !== active}
          tabIndex={0}
          // The panel is a Tab stop, so it needs a ring a keyboard reader can
          // see when focus lands on it.
          className="mt-5 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
