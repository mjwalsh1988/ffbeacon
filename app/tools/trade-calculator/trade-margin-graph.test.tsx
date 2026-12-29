import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { READER_SIDE_ORDER, READER_SIDE_PHRASE } from "@/lib/signal-check/reader-sides";
import { TradeMarginGraph } from "./trade-margin-graph";

const label = (html: string) => /aria-label="([^"]*)"/.exec(html)![1];
const fills = (html: string) =>
  [...html.matchAll(/class="h-full (bg-\w+)" style="width:([\d.]+)%"/g)].map((m) => [m[1], m[2]]);
const texts = (html: string) =>
  [...html.matchAll(/<span>(.*?)<\/span>/g)].map((m) => m[1]!.replace(/<!-- -->/g, ""));

const base = { marginPct: 26, winnerSide: "a" as const };

describe("TradeMarginGraph", () => {
  it("runs from Side A to Side B by default", () => {
    const html = renderToStaticMarkup(
      <TradeMarginGraph {...base} sideALabel="Side A" sideBLabel="Side B" />,
    );
    expect(label(html)).toBe(
      "Side A holds about 63 percent of the trade value and Side B holds about 37 percent. Side A is favored.",
    );
    expect(fills(html)).toEqual([["bg-ink", "63"], ["bg-violet", "37"]]);
    expect(texts(html)).toEqual(["Side A 63%", "Side B 37%"]);
  });

  const reader = {
    sideALabel: "You receive",
    sideBLabel: "You send",
    order: READER_SIDE_ORDER,
    spokenNames: READER_SIDE_PHRASE,
  };

  it("puts the bar, the text and the summary in the given order", () => {
    const html = renderToStaticMarkup(<TradeMarginGraph {...base} {...reader} />);
    expect(label(html)).toBe(
      "What you send holds about 37 percent of the trade value and what you receive holds about 63 percent. What you receive is favored.",
    );
    expect(fills(html)).toEqual([["bg-violet", "37"], ["bg-ink", "63"]]);
    expect(texts(html)).toEqual(["You send 37%", "You receive 63%"]);
  });

  it("keeps each total with its side, and says when it is close", () => {
    const html = renderToStaticMarkup(
      <TradeMarginGraph
        {...reader}
        marginPct={0}
        winnerSide={null}
        isNeutral
        totalA={5100}
        totalB={4900}
      />,
    );
    expect(texts(html)).toEqual(["You send 4,900", "You receive 5,100"]);
    expect(label(html)).toMatch(/what you receive holds about 51 percent\. The two sides are close to even\.$/);
  });
});
