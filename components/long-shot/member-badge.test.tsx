import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BoardRow } from "@/lib/long-shot/leaderboards";
import { BoardRowItem } from "./board-row";
import { Podium } from "./podium";

/** The markup with tags removed, which is what a screen reader walks. */
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");

const row: BoardRow = {
  rank: 1,
  name: "Michael",
  avatarUrl: null,
  isYou: false,
  badge: { style: "mark_full", label: "Admin" },
  figure: 300,
  secondary: 0,
};

describe("Long Shot member badges", () => {
  it("draws the badge after the name on a board row", () => {
    const markup = renderToStaticMarkup(
      <BoardRowItem row={row} figureUnit="points" secondaryLabel={null} />,
    );
    expect(text(markup)).toContain("Michael, Admin");
  });

  it("draws the badge after the name on the podium", () => {
    expect(text(renderToStaticMarkup(<Podium rows={[row]} />))).toContain("Michael, Admin");
  });
});
