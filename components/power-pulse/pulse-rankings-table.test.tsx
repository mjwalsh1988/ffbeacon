import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { emphasisForCategory } from "@/lib/league-emphasis";
import { PulseRankingsTable } from "./pulse-rankings-table";

vi.mock("@/app/actions/league-power-pulse", () => ({}));

const caption = (category: "dynasty" | "redraft") => {
  const html = renderToStaticMarkup(
    <PulseRankingsTable
      teams={[]}
      sleeperLeagueId="1"
      linkUsername={null}
      valueLabel={null}
      emphasis={emphasisForCategory(category)}
    />,
  );
  return html.slice(html.indexOf("<caption"), html.indexOf("</caption>")).replace(/<!-- -->/g, "");
};

describe("PulseRankingsTable caption", () => {
  it("names the control that opens a breakdown", () => {
    const text = caption("dynasty");
    expect(text).toContain("Use the button at the end of a row for the full breakdown.");
    expect(text).toContain("On a phone, use the team name.");
    expect(text).not.toContain("Columns:");
  });

  it("explains up and down with the column's own rank name", () => {
    expect(caption("dynasty")).toContain("how far the value rank differs from the Power Pulse rank");
    expect(caption("redraft")).toContain("how far the leverage rank differs from the Power Pulse rank");
  });
});
