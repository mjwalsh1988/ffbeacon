import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadPickPricing } from "@/lib/pick-pricing";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { DecisionValuesNotice, decisionValuesSentence } from "./decision-values-notice";
import {
  DecisionValuesAnnouncement,
  useDecisionValuesSuffix,
} from "./decision-values-announcement";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: () => async () => ({}) }));

describe("DecisionValuesNotice", () => {
  it("renders nothing for an FF Beacon reader", () => {
    const html = renderToStaticMarkup(
      <DecisionValuesNotice decisionSourceName="FF Beacon" readerSourceName={null} />,
    );
    expect(html).toBe("");
  });

  it("tells a KTC reader, in two short sentences, by display name", () => {
    const sentence = decisionValuesSentence("FF Beacon", "KeepTradeCut");
    expect(sentence).toBe(
      "This result uses FF Beacon values, not KeepTradeCut. KeepTradeCut does not put a value on everything that can be traded, so we grade every trade and move on FF Beacon values.",
    );
    expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(35);
    const html = renderToStaticMarkup(
      <DecisionValuesNotice
        decisionSourceName="FF Beacon"
        readerSourceName="KeepTradeCut"
        className="mt-4"
      />,
    );
    expect(html).toContain(sentence);
    expect(html).toContain('role="note"');
    expect(html).toContain("mt-4");
    expect(html).not.toContain("aria-live");
  });

  it("hands the same sentence to a verdict announcement, once", () => {
    function Probe() {
      return createElement("p", null, `Verdict.${useDecisionValuesSuffix()}`);
    }
    const sentence = decisionValuesSentence("FF Beacon", "KeepTradeCut");
    expect(
      renderToStaticMarkup(
        <DecisionValuesAnnouncement sentence={sentence}>
          <Probe />
        </DecisionValuesAnnouncement>,
      ),
    ).toBe(`<p>Verdict. ${sentence}</p>`);
    expect(renderToStaticMarkup(<Probe />)).toBe("<p>Verdict.</p>");
  });

  // The pick notice comes from the same pricing: on FF Beacon values there is
  // no substitute pick source, so a graded surface never shows both.
  it("is never doubled by the pick notice on a graded surface", async () => {
    const pricing = await loadPickPricing("any-format", FFBEACON_SOURCE_SLUG);
    expect(pricing.backupSource).toBeNull();
  });
});

// Each surface mounts the notice exactly once, and under its result.
describe("where the grading notice is mounted", () => {
  const root = path.join(__dirname, "..");
  it.each([
    ["app/leagues/[league_id]/trade-ideas/page.tsx", "<BuildSection"],
    ["app/leagues/[league_id]/transactions/page.tsx", "<SignalCheckTradeCard"],
    ["app/leagues/[league_id]/waivers/page.tsx", "<WaiversPanel"],
    ["app/leagues/[league_id]/game-plan/page.tsx", "<BlueprintBody"],
    ["app/tools/trade-calculator/page.tsx", "<CalculatorSlot"],
    ["app/tools/trade-calculator/v/[shareId]/page.tsx", "<ValueAdjustmentRow"],
    ["app/tools/faab/page.tsx", "<FaabForm"],
    ["app/tools/faab/guillotine/page.tsx", "<FaabForm"],
    ["app/tools/on-the-clock/on-the-clock-client.tsx", "<DraftGrades"],
    ["app/games/would-you-rather/would-you-rather-client.tsx", "<VerdictPanel"],
    ["components/trade-finder-panel.tsx", "<TradeFinder\n"],
    ["components/player-profile/trades-tab.tsx", "<SignalCheckTradeCard"],
    ["components/manager-pulse/trading-section.tsx", "<PatternCards"],
  ])("%s", (file, result) => {
    const source = readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
    expect(source.split("<DecisionValuesNotice")).toHaveLength(2);
    expect(source.indexOf(result)).toBeGreaterThan(-1);
    expect(source.indexOf("<DecisionValuesNotice")).toBeGreaterThan(source.indexOf(result));
  });
});
