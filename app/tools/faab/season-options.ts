import { SITE_TIME_ZONE } from "@/lib/datetime";
import { currentNflSeason } from "@/lib/nfl-season";

/**
 * Seasons the optional league panel offers, the default first.
 *
 * Derived here rather than in the browser so the list is identical in the
 * server render and the client one. The default is the season in play
 * (lib/nfl-season.ts), so January and February still open on the season that
 * started the year before. Some leagues renew early, so in those two months the
 * new calendar year is offered too, after the others and never as the default.
 * The calendar year is read in America/New_York, per the site-wide time rule.
 */
export function seasonOptions(): string[] {
  const season = Number(currentNflSeason());
  const calendarYear = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: SITE_TIME_ZONE,
      year: "numeric",
    }).format(new Date()),
  );
  const options = [String(season), String(season - 1)];
  if (calendarYear > season) options.push(String(calendarYear));
  return options;
}
