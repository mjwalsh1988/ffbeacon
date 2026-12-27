import { SITE_TIME_ZONE } from "@/lib/datetime";

/**
 * A stored kickoff in epoch ms, or null when it states no time. A kickoff at
 * exactly 12:00 AM Eastern is how a game with no time yet is stored, so it says
 * nothing.
 */
export function kickoffMs(kickoffAt: string | null | undefined): number | null {
  const kickoff = Date.parse(kickoffAt ?? "");
  if (!Number.isFinite(kickoff)) return null;
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: SITE_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(kickoff);
  return clock === "00:00" ? null : kickoff;
}
