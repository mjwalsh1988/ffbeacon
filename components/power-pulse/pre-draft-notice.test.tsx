import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { resolveReadiness } from "@/lib/league-readiness";
import { PreDraftNotice } from "./pre-draft-notice";

const readiness = (status: string) =>
  resolveReadiness({ status, rostersFilled: false, hasSchedule: false });

const teams = [
  {
    rosterRowId: "r1",
    sleeperRosterId: 1,
    teamName: "Harbor Lights",
    ownerHandle: "keeper",
    ownerAvatarId: null,
  },
];

describe("PreDraftNotice without a draft room link", () => {
  it.each(["pre_draft", "drafting"])("renders the full notice as before (%s)", (status) => {
    expect(
      renderToStaticMarkup(
        <PreDraftNotice readiness={readiness(status)} teams={teams} season="2026" />,
      ),
    ).toMatchSnapshot();
  });

  it.each(["pre_draft", "drafting"])("renders the inline notice as before (%s)", (status) => {
    expect(
      renderToStaticMarkup(
        <PreDraftNotice
          readiness={readiness(status)}
          teams={[]}
          season="2026"
          variant="inline"
        />,
      ),
    ).toMatchSnapshot();
  });
});

describe("PreDraftNotice with a draft room link", () => {
  const render = (status: string, variant: "full" | "inline") =>
    renderToStaticMarkup(
      <PreDraftNotice
        readiness={readiness(status)}
        teams={[]}
        season="2026"
        variant={variant}
        draftRoomHref="/leagues/1048/draft"
      />,
    );

  it.each(["full", "inline"] as const)("links to the draft room (%s)", (variant) => {
    const html = render("pre_draft", variant);
    expect(html).toContain('href="/leagues/1048/draft"');
    expect(html).toContain("Open the draft room");
    expect(html).not.toContain("Drafting now");
  });

  it.each(["full", "inline"] as const)("says Drafting now while drafting (%s)", (variant) => {
    expect(render("drafting", variant)).toContain("Drafting now");
  });
});
