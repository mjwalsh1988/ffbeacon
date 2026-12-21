import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
}));

vi.mock("@/components/app-shell/sidebar-state", () => ({
  useMobileNav: () => ({
    mobileOpen: false,
    setMobileOpen: () => {},
    menuTriggerRef: { current: null },
  }),
}));

import { MobileTabBar } from "./mobile-tab-bar";

function tabs(html: string): Array<{ href: string; text: string }> {
  return [...html.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(
    (match) => ({ href: match[1], text: match[2] }),
  );
}

describe("MobileTabBar", () => {
  it("has the four tabs and the Menu button, Home by default", () => {
    state.pathname = "/";
    const html = renderToStaticMarkup(<MobileTabBar />);
    expect(tabs(html)).toEqual([
      { href: "/", text: "Home" },
      { href: "/rankings", text: "Rankings" },
      { href: "/tools", text: "Tools" },
      { href: "/tools/league-pulse", text: "Leagues" },
    ]);
    expect(html).toMatch(/<button[^>]*>Menu<\/button>/);
  });

  it("is the same markup with homeLabel Home as with none", () => {
    state.pathname = "/rankings";
    expect(renderToStaticMarkup(<MobileTabBar homeLabel="Home" />)).toBe(
      renderToStaticMarkup(<MobileTabBar />),
    );
  });

  it("relabels only the Home tab, link and current state unchanged", () => {
    state.pathname = "/";
    const html = renderToStaticMarkup(<MobileTabBar homeLabel="My cockpit" />);
    expect(tabs(html)).toEqual([
      { href: "/", text: "My cockpit" },
      { href: "/rankings", text: "Rankings" },
      { href: "/tools", text: "Tools" },
      { href: "/tools/league-pulse", text: "Leagues" },
    ]);
    expect(html).toMatch(/<a href="\/" aria-current="page"[^>]*>My cockpit<\/a>/);
    expect(html).not.toContain(">Home<");
    expect(html.replace("My cockpit", "Home")).toBe(
      renderToStaticMarkup(<MobileTabBar />),
    );
  });

  it("marks one tab current off the pathname", () => {
    state.pathname = "/leagues/123";
    const html = renderToStaticMarkup(<MobileTabBar homeLabel="My cockpit" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(
      /<a href="\/tools\/league-pulse" aria-current="page"[^>]*>Leagues<\/a>/,
    );
  });
});
