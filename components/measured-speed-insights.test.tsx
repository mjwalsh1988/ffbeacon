import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { MeasuredSpeedInsights } from "./measured-speed-insights";

type Send = (event: { type: "vital"; url: string }) => unknown;
const h = vi.hoisted(() => ({ beforeSend: undefined as unknown }));
vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: ({ beforeSend }: { beforeSend: unknown }) => {
    h.beforeSend = beforeSend;
    return null;
  },
}));

it("sends nothing about a draft card, and everything about other pages", () => {
  renderToStaticMarkup(<MeasuredSpeedInsights />);
  const send = h.beforeSend as Send;
  expect(send({ type: "vital", url: `https://ffbeacon.com/draft-card/${"a".repeat(32)}` })).toBeNull();
  expect(send({ type: "vital", url: "/draft-card/abc?x=1" })).toBeNull();
  const event = { type: "vital" as const, url: "https://ffbeacon.com/tools/mock-draft" };
  expect(send(event)).toBe(event);
});

it("sends a mock draft room page without its code", () => {
  renderToStaticMarkup(<MeasuredSpeedInsights />);
  const send = h.beforeSend as Send;
  expect(send({ type: "vital", url: "https://ffbeacon.com/mock-draft/abc123def4/results" })).toEqual({
    type: "vital",
    url: "https://ffbeacon.com/mock-draft/[code]/results",
  });
  expect(send({ type: "vital", url: "https://ffbeacon.com/mock-draft/new?from=abc123def4" })).toEqual({
    type: "vital",
    url: "https://ffbeacon.com/mock-draft/new?from=[code]",
  });
});
