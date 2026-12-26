import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RankerStrip } from "./ranker-strip";

describe("Beacon Ranker strip on the player overview", () => {
  const html = renderToStaticMarkup(
    <RankerStrip playerSurname="Robinson" teamDefense={false} />,
  );
  const text = html.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'");

  it("is one link to the builder, named by the tool, the sentence and the action", () => {
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html.startsWith("<a ")).toBe(true);
    expect(html.endsWith("</a>")).toBe(true);
    expect(html).toContain('href="/tools/custom-rankings"');
    expect(text).toBe(
      "Beacon Ranker Think Robinson belongs higher or lower? Build your own rankings and see how they compare. Start your rankings",
    );
  });

  it("speaks of a team defense in the plural", () => {
    const defense = renderToStaticMarkup(<RankerStrip playerSurname="Cardinals" teamDefense />);
    expect(defense).toContain("Think the Cardinals belong higher or lower?");
  });

  it("replaces the bare text link and is shown to every reader", () => {
    const tab = readFileSync(
      join(process.cwd(), "components/player-profile/overview-tab.tsx"),
      "utf8",
    );
    expect(tab).not.toContain("Rank him yourself");
    expect(tab).toContain("\n      <RankerStrip playerSurname={playerSurname}");
  });
});
