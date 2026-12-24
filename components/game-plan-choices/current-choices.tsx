"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { ChoiceGroup, ChoiceItem } from "@/lib/league-blueprint/choice-groups";
import { focusLost } from "./focus-lost";

/**
 * What is set right now, one real list per kind of choice, each item with a
 * button that takes it off.
 *
 * Removing an item destroys the button that was pressed, so focus is placed on
 * purpose: the button that took its place, the one before it at the end of a
 * list, or this block's heading once a list is empty. A button can also go by
 * itself, when an addition is refused, and the heading takes focus then too.
 */
export function CurrentChoices({
  id,
  groups,
  headingLevel,
  onRemove,
  refusedKeys,
  statusId,
}: {
  id: string;
  groups: ChoiceGroup[];
  headingLevel: 3 | 4;
  onRemove: (item: ChoiceItem) => void;
  /** Items whose removal was refused, so they are still here. */
  refusedKeys: ReadonlySet<string>;
  /** The line that says why. */
  statusId: string;
}) {
  const Heading = `h${headingLevel}` as "h3" | "h4";
  const GroupHeading = `h${headingLevel + 1}` as "h4" | "h5";
  const headingRef = useRef<HTMLHeadingElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const focusNext = useRef<string | null>(null);
  /** The item whose button last had focus. */
  const held = useRef<string | null>(null);

  useEffect(() => {
    const wanted = focusNext.current;
    if (wanted === null) {
      if (held.current === null || buttons.current.has(held.current)) return;
      held.current = null;
      if (focusLost()) headingRef.current?.focus();
      return;
    }
    focusNext.current = null;
    (buttons.current.get(wanted) ?? headingRef.current)?.focus();
  }, [groups]);

  const remove = (group: ChoiceGroup, index: number) => {
    const neighbor = group.items[index + 1] ?? group.items[index - 1];
    focusNext.current = neighbor?.key ?? "";
    onRemove(group.items[index]);
  };

  const shown = groups.filter((g) => g.items.length > 0);
  return (
    <div>
      <Heading
        id={id}
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-bold text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Your current choices
      </Heading>
      {shown.length === 0 ? (
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">Nothing is set, so you see the standard advice.</p>
      ) : (
        <div className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {shown.map((group) => (
            <div key={group.key} className="min-w-0">
              <GroupHeading id={`${id}-${group.key}`} className="ss-label text-ink-subtle">
                {group.title}
              </GroupHeading>
              <ul role="list" aria-labelledby={`${id}-${group.key}`} className="mt-1 divide-y divide-line-soft border-y border-line-soft">
                {group.items.map((item, i) => (
                  <li key={item.key} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 break-words py-2 text-[15px] text-ink">{item.label}</span>
                    <button
                      type="button"
                      ref={(node) => {
                        if (node) buttons.current.set(item.key, node);
                        else buttons.current.delete(item.key);
                      }}
                      onFocus={() => {
                        held.current = item.key;
                      }}
                      onClick={() => remove(group, i)}
                      aria-label={item.removeName}
                      aria-describedby={refusedKeys.has(item.key) ? statusId : undefined}
                      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 px-2 text-sm font-bold text-ink underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
