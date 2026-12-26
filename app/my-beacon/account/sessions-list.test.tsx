import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ revokeOtherSessions: vi.fn() }));

import { SessionsList, type SessionRow } from "./sessions-list";

function render(user_agent: string | null) {
  const row: SessionRow = {
    id: "a",
    created_at: "2026-12-01T12:00:00Z",
    updated_at: null,
    refreshed_at: null,
    not_after: null,
    user_agent,
    is_current: true,
  };
  return renderToStaticMarkup(<SessionsList sessions={[row]} />);
}

describe("SessionsList", () => {
  it.each(["node", "Vercel Edge Functions", "Next.js Middleware", null])(
    "says Unknown device for %s and explains it",
    (agent) => {
      const html = render(agent);
      expect(html).toContain("Unknown device");
      expect(html).toContain("we did not record which browser it was");
      expect(html).not.toContain("on Unknown");
    },
  );

  it.each([
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Safari on iOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      "Chrome on Windows",
    ],
  ])("names a real browser", (agent, label) => {
    const html = render(agent);
    expect(html).toContain(label);
    expect(html).not.toContain("Unknown device");
  });

  const row = (id: string, is_current: boolean): SessionRow => ({
    id,
    created_at: null,
    updated_at: null,
    refreshed_at: null,
    not_after: null,
    user_agent: null,
    is_current,
  });
  const list = (rows: SessionRow[]) => renderToStaticMarkup(<SessionsList sessions={rows} />);

  it("counts the other sessions when this device is known", () => {
    expect(list([row("a", true), row("b", false)])).toContain("1 other session");
    expect(list([row("a", true)])).not.toContain("Sign out other sessions");
  });

  it("gives no count of others when this device is unknown", () => {
    const html = list([row("a", false), row("b", false)]);
    expect(html).toContain("We could not tell which session is this device.");
    expect(html).toContain("Sign out other sessions");
    expect(html).not.toMatch(/\d other session/);
    expect(list([row("a", false)])).not.toContain("Sign out other sessions");
  });

  it("prints no network address", () => {
    expect(render("node")).not.toMatch(/\bIP\b/);
  });
});
