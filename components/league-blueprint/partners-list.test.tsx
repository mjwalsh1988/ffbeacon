import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NO_PARTNERS } from "@/lib/league-blueprint/partners";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { PartnersList } from "./partners-list";

const view = (tradesClosed: string | null) =>
  ({ tradesClosed, partners: [], rosterId: 1, sleeperLeagueId: "1" }) as unknown as BlueprintView;

describe("ideal trade partners", () => {
  it("shows the gate's sentence while trades are closed", () => {
    const html = renderToStaticMarkup(
      <PartnersList view={view("Trades closed after week 11.")} linkUsername={null} linkSource={null} />,
    );
    expect(html).toContain("Trades closed after week 11.");
    expect(html).not.toContain(NO_PARTNERS);
  });

  it("is unchanged while trades are open", () => {
    const html = renderToStaticMarkup(<PartnersList view={view(null)} linkUsername={null} linkSource={null} />);
    expect(html).toContain(NO_PARTNERS);
  });
});
