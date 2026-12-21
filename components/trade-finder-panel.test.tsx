import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { TradeFinderPanel } from "./trade-finder-panel";

vi.mock("@/components/side-panel", () => ({
  SidePanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/trade-finder", () => ({
  TradeFinder: () => <div />,
}));

const base = {
  open: true,
  onClose: () => {},
  sleeperLeagueIds: ["1"],
  sleeperUserId: "u1",
  sleeperUsername: null,
  syncedLeagueCount: 1,
  sourceSlug: "ktc",
};

describe("TradeFinderPanel decision notice", () => {
  it("shows the notice when the reader is on another source", () => {
    const html = renderToStaticMarkup(
      <TradeFinderPanel {...base} decisionSourceName="FF Beacon" readerSourceName="KeepTradeCut" />,
    );
    expect(html).toContain('data-testid="decision-values-notice"');
    expect(html).toContain("FF Beacon");
    expect(html).toContain("KeepTradeCut");
  });

  it("shows no notice without a reader source name", () => {
    const html = renderToStaticMarkup(
      <TradeFinderPanel {...base} decisionSourceName="FF Beacon" readerSourceName={null} />,
    );
    expect(html).not.toContain("decision-values-notice");
  });

  it("shows no notice when the props are omitted", () => {
    expect(renderToStaticMarkup(<TradeFinderPanel {...base} />)).not.toContain("decision-values-notice");
  });
});
