import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { LeagueViewRefused } = await import("./league-view-refused");

describe("the suspended league page", () => {
  const html = renderToStaticMarkup(
    <LeagueViewRefused reason="suspended" sleeperLeagueId="123" />,
  );

  it("is not an alert and has one h1", () => {
    expect(html).not.toContain('role="alert"');
    expect(html.split("<h1").length - 1).toBe(1);
    expect(html).toContain("This account is suspended");
  });

  it("offers the same choices as every other suspended page", () => {
    expect(html).toContain('href="/contact"');
    expect(html).toContain('href="/my-beacon/orders"');
    expect(html).toContain('action="/auth/signout"');
    expect(html).not.toContain("Try this league again");
  });
});
