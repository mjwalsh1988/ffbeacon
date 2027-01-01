import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeaderboardPanel } from "./leaderboard-panel";

/** The markup with tags removed, which is what a screen reader walks. */
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");

describe("Signal Scout member badges", () => {
  it("draws the badge after the name on a board row", () => {
    const markup = renderToStaticMarkup(
      <LeaderboardPanel
        variant="sheet"
        boards={["daily"]}
        activeBoard="daily"
        onSelectBoard={() => {}}
        view={{
          board: "daily",
          page: 1,
          totalPages: 1,
          yourRank: null,
          rows: [
            {
              rank: 1,
              scout: "Michael",
              avatarUrl: null,
              isYou: false,
              badge: { style: "tag_lamp", label: "Mod" },
              points: 300,
              rounds: 2,
              accuracy: 50,
            },
          ],
        }}
        loading={false}
        error={null}
        teaser={false}
        onRetry={() => {}}
        onPageChange={() => {}}
      />,
    );
    expect(text(markup)).toContain("Michael, Mod");
  });
});
