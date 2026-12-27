import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { NavLevels } from "./nav-levels";
import type { NavNode } from "@/lib/nav-types";

const tree = [
  { id: "a", label: "Rankings", hint: "Player values", href: "/rankings", icon: "rankings" },
  {
    id: "b",
    label: "Tools",
    hint: "Calculators",
    href: "/tools",
    icon: "tools",
    children: [{ id: "c", label: "FAAB", hint: "Bids", href: "/tools/faab", icon: "tools" }],
  },
] as unknown as NavNode[];

// The server render has level one and, with a default section, level two.
const html = renderToStaticMarkup(
  <NavLevels
    tree={tree}
    activeSectionId={null}
    activeChildId={null}
    variant="drawer"
    defaultOpenId="b"
  />,
);

const rows = [...html.matchAll(/<(?:a|button)\b[^>]*class="([^"]*)"/g)].map((m) => m[1]);

describe("drawer borders", () => {
  it("rules every nav row with the quiet token", () => {
    expect(rows.length).toBeGreaterThan(3);
    for (const row of rows) {
      expect(row).toContain("border-b-line-soft");
      expect(row).not.toMatch(/border-b-line(\s|$)/);
    }
  });

  it("draws no border around an idle icon", () => {
    expect(html).toContain("border-2 border-transparent text-ink");
    expect(html).not.toContain("border-2 border-line");
  });

  it("keeps the mid rule under the section title", () => {
    expect(html).toMatch(/<h2[^>]*class="ss-kicker[^"]*border-b border-line px-2/);
  });

  it("keeps every link and its name, in order", () => {
    const names = ["Rankings", "Tools", "Back to main menu", "All Tools", "FAAB"];
    let from = 0;
    for (const name of names) {
      from = html.indexOf(`>${name}<`, from);
      expect(from).toBeGreaterThan(-1);
    }
  });
});
