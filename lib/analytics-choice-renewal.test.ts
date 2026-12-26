import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { keepAnalyticsChoice } from "./analytics-choice-renewal";

const run = (cookie: string, dest: string | null, accept = "*/*", method = "GET") =>
  keepAnalyticsChoice(
    new NextRequest("https://ffbeacon.com/", {
      method,
      headers: { cookie, accept, ...(dest === null ? {} : { "sec-fetch-dest": dest }) },
    }),
    NextResponse.next(),
  ).cookies.get("ffb-analytics");

describe("keepAnalyticsChoice", () => {
  it("renews a saved choice for a year on a page load", () => {
    expect(run("ffb-analytics=off", "document")).toMatchObject({ value: "off", maxAge: 31_536_000, path: "/" });
  });

  it("goes by the Accept header in a browser that does not say what the request is for", () => {
    const html = "text/html,application/xhtml+xml,*/*;q=0.8";
    expect(run("ffb-analytics=off", null, html)).toMatchObject({ value: "off" });
    expect(run("ffb-analytics=off", null)).toBeUndefined();
    expect(run("ffb-analytics=off", null, html, "POST")).toBeUndefined();
    expect(run("ffb-analytics=off", "empty", html)).toBeUndefined();
  });

  it("leaves a background request, no choice and a forged value alone", () => {
    expect(run("ffb-analytics=off", "empty")).toBeUndefined();
    expect(run("", "document")).toBeUndefined();
    expect(run("ffb-analytics=maybe", "document")).toBeUndefined();
  });
});
