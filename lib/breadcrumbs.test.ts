import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, buildBreadcrumbs, hasOwnBreadcrumbJsonLd } from "./breadcrumbs";
import { RANKINGS_HUB_HREF } from "@/lib/rankings-hub";

const SITE = "https://ffbeacon.com";

type ListItem = { name: string; item: string };
function items(pathname: string): ListItem[] {
  const ld = breadcrumbJsonLd(pathname, SITE) as { itemListElement: ListItem[] } | null;
  return ld?.itemListElement ?? [];
}

describe("crumbs with no page of their own", () => {
  it("still link My Beacon's own rankings list, which is a real page", () => {
    const crumbs = buildBreadcrumbs("/my-beacon/rankings/abc123");
    expect(crumbs[1].href).toBe("/my-beacon/rankings");
  });

  it("name only the emailed sign-in page, which has no pages above it", () => {
    expect(buildBreadcrumbs("/auth/callback/confirm")).toEqual([
      { label: "Finish signing in", href: undefined },
    ]);
    expect(items("/auth/callback/confirm").map((i) => i.item)).toEqual([
      `${SITE}/`,
      `${SITE}/auth/callback/confirm`,
    ]);
  });

  it("do not link /brief/relay, which has no page", () => {
    const crumbs = buildBreadcrumbs("/brief/relay/some-report");
    expect(crumbs.map((c) => c.href)).toEqual(["/brief", undefined, undefined]);
  });

  it("leave the non-navigable step out of the structured data", () => {
    expect(items("/brief/relay/some-report").map((i) => i.item)).toEqual([
      `${SITE}/`,
      `${SITE}/brief`,
      `${SITE}/brief/relay/some-report`,
    ]);
    // Every step names a URL, and no URL but the page's own is repeated.
    const urls = items("/tools/trade-calculator/v/xyz").map((i) => i.item);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("number the remaining steps without gaps", () => {
    const ld = breadcrumbJsonLd("/brief/relay/some-report", SITE) as {
      itemListElement: Array<{ position: number }>;
    };
    expect(ld.itemListElement.map((i) => i.position)).toEqual([1, 2, 3]);
  });
});

describe("ordinary trails", () => {
  it("link Players to the directory, which takes the shared structured data", () => {
    expect(buildBreadcrumbs("/players/bo-nix")[0]).toEqual({ label: "Players", href: "/players" });
    expect(hasOwnBreadcrumbJsonLd("/players")).toBe(false);
    expect(hasOwnBreadcrumbJsonLd("/players/bo-nix")).toBe(true);
  });

  it("link every step but the last", () => {
    const crumbs = buildBreadcrumbs("/tools/faab");
    expect(crumbs).toEqual([
      { label: "Tools", href: "/tools" },
      { label: "FAAB Calculator", href: undefined },
    ]);
  });

  it("keep every step in the structured data when each has a page", () => {
    expect(items("/tools/faab").map((i) => i.name)).toEqual(["Home", "Tools", "FAAB Calculator"]);
  });

  it("name the IDP rankings under Rankings", () => {
    expect(items("/rankings/idp").map((i) => i.name)).toEqual(["Home", "Rankings", "IDP Rankings"]);
    expect(buildBreadcrumbs("/rankings/idp").at(-1)).toEqual({ label: "IDP Rankings", href: undefined });
    // The Rankings step goes to the hub, never through to a saved format's board.
    expect(buildBreadcrumbs("/rankings/idp")[0].href).toBe(RANKINGS_HUB_HREF);
  });

  it("put the guillotine calculator under the FAAB calculator", () => {
    expect(buildBreadcrumbs("/tools/faab/guillotine")).toEqual([
      { label: "Tools", href: "/tools" },
      { label: "FAAB Calculator", href: "/tools/faab" },
      { label: "Guillotine Calculator", href: undefined },
    ]);
    expect(items("/tools/faab/guillotine").map((i) => i.name)).toEqual([
      "Home",
      "Tools",
      "FAAB Calculator",
      "Guillotine Calculator",
    ]);
  });
});

describe("order pages", () => {
  const ID = "ce97f51a-9aa0-4711-879b-829db1a09739";

  it.each(["/my-beacon/orders", "/admin/orders"])("never spell out the order id under %s", (base) => {
    const crumbs = buildBreadcrumbs(`${base}/${ID}`);
    expect(crumbs.at(-1)).toEqual({ label: "Order", href: undefined });
    expect(crumbs.at(-2)).toEqual({ label: "Orders", href: base });
    expect(items(`${base}/${ID}`).at(-1)?.name).toBe("Order");
  });

  it("leave the other admin order pages their own names", () => {
    expect(buildBreadcrumbs("/admin/orders/settings").at(-1)?.label).toBe("Settings");
  });
});

describe("mock draft crumbs", () => {
  it("links the Mock Draft crumb to a page that exists", () => {
    expect(buildBreadcrumbs("/mock-draft/new")).toEqual([
      { label: "Mock Draft", href: "/tools/mock-draft" },
      { label: "New", href: undefined },
    ]);
    // A room's code is never read out.
    expect(buildBreadcrumbs("/mock-draft/abc123def4/results").map((crumb) => crumb.label)).toEqual([
      "Mock Draft",
      "Draft room",
      "Results",
    ]);
    expect(buildBreadcrumbs("/mock-draft/abc123def4").at(-1)).toEqual({ label: "Draft room", href: undefined });
    expect(buildBreadcrumbs("/mock-draft/abc123def4/results")[0]).toEqual({
      label: "Mock Draft",
      href: "/tools/mock-draft",
    });
  });
});
