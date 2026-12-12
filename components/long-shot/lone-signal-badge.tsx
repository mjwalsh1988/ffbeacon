/**
 * The Lone Signal badge (plan 18A.11): the words and a radio tower in a lamp
 * .ss-tag.
 */

import { RadioTower } from "lucide-react";

export function LoneSignalBadge({ label = "Lone Signal" }: { label?: string }) {
  return (
    <span className="ss-tag ss-tag-lamp inline-flex items-center gap-1.5">
      <RadioTower aria-hidden="true" className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}
