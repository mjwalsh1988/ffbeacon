import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlueprintCta } from "@/components/league-blueprint/blueprint-cta";

const props = {
  sleeperLeagueId: "1",
  linkUsername: null,
  viewerRosterId: null,
  viewerTeamName: null,
  figure: null,
};

describe("BlueprintCta before the paywall date", () => {
  it("says when the free period ends", () => {
    const out = renderToStaticMarkup(<BlueprintCta {...props} freeUntil="February 1, 2027" />);
    expect(out).toContain("Game Plan, free until February 1, 2027");
    expect(out).toContain("It is free until February 1, 2027, then it is part of Beacon Plus.");
    expect(out).toContain("About Beacon Plus");
  });

  it("says nothing about Beacon Plus otherwise", () => {
    expect(renderToStaticMarkup(<BlueprintCta {...props} />)).not.toContain("Beacon Plus");
  });
});
