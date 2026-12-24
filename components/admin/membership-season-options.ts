import { formatEasternDate } from "@/lib/datetime";
import type { MembershipSettings } from "@/lib/membership/default-settings";
import { seasonAt, seasonWindow } from "@/lib/membership/seasons";

/** The seasons an admin can grant: the current or next one and the two after. */
export function membershipSeasonOptions(now: Date, settings: MembershipSettings) {
  const first = seasonAt(now, settings).year;
  return [first, first + 1, first + 2].map((year) => {
    const { startsAt, endsAt } = seasonWindow(year, settings);
    // The end is exclusive, so the last day is the one before it.
    const last = new Date(endsAt.getTime() - 1);
    return {
      year,
      label: `${year}: ${formatEasternDate(startsAt.toISOString())} to ${formatEasternDate(last.toISOString())}`,
    };
  });
}
