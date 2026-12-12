/**
 * The stage (plan 18A.2): the one ruled area the whole game lives on, opened by
 * a heavy top rule with no box around it. Inside it there are no nested
 * bordered boxes: sections are separated by rules and spacing.
 *
 * `ribbon` draws the demo's "Sample" label as a flat tag in the top corner.
 * The word is real text, so it is read as well as seen.
 */

import type { ReactNode } from "react";

export function Stage({
  children,
  ribbon,
  labelledBy,
  as: Tag = "section",
}: {
  children: ReactNode;
  ribbon?: string;
  labelledBy?: string;
  as?: "section" | "div";
}) {
  return (
    <Tag aria-labelledby={labelledBy} className="relative mx-auto w-full max-w-3xl border-t-6 border-line pt-6">
      {ribbon && <div className="ss-tag ss-tag-lamp absolute right-0 top-3 z-10 uppercase">{ribbon}</div>}
      <div className="relative">{children}</div>
    </Tag>
  );
}
