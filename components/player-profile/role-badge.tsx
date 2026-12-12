/**
 * Shared depth-chart role badge (Starter / Handcuff / Backup / Depth Piece /
 * Dart Throw). One tag-fill map (fill and border style differ, words carry it) so the hero badge and the depth chart card always
 * agree. Role text itself is produced by depthRoleLabel in lib/player-profile.
 */

import { Layers } from "lucide-react";

const ROLE_CLASS: Record<string, string> = {
  Starter: "ss-tag ss-tag-ink",
  Handcuff: "ss-tag ss-tag-dashed",
  Backup: "ss-tag",
  "Depth Piece": "ss-tag ss-tag-dotted",
  "Dart Throw": "ss-tag ss-tag-violet",
  // Defenders (plan R-24): a third man at a sub-position is a reserve.
  Reserve: "ss-tag ss-tag-wash",
};

export function roleBadgeClass(role: string): string {
  return ROLE_CLASS[role] ?? "ss-tag ss-tag-wash";
}

export function RoleBadge({ role, className = "" }: { role: string; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${roleBadgeClass(
        role,
      )} ${className}`}
    >
      <Layers aria-hidden="true" className="h-3.5 w-3.5" />
      {role}
    </span>
  );
}
