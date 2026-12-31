import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const { resolveMatch, dismissMatch } = vi.hoisted(() => ({ resolveMatch: vi.fn(), dismissMatch: vi.fn() }));
vi.mock("@/app/admin/beacon-brief/actions", () => ({ resolveMatch, dismissMatch }));
vi.mock("next/link", () => ({ default: "a" }));

const { ModerationManager } = await import("./moderation-manager");

const manager = (type: "player_match" | "team_match", reason: string | null, relayStatus: string | null = "published") =>
  createElement(ModerationManager, {
    teams: [],
    items: [
      {
        type,
        id: "m",
        created_at: "2026-12-25T00:00:00Z",
        rawName: "Jalin Hyatt",
        reason,
        candidates: [{ id: "p", label: "Jalin Hyatt (WR - NYG)" }],
        articleTitle: null,
        articleSlug: null,
        articleReady: false,
        relayStatus,
        post: null,
      },
    ],
  });
const row = (...args: Parameters<typeof manager>) => renderToStaticMarkup(manager(...args));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}

async function press(container: FakeElement, name: string): Promise<void> {
  const button = container.querySelectorAll("button").find((b) => b.textContent?.startsWith(name))!;
  button.focus();
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
}

describe("why a name needs review", () => {
  it("says when the post does not name him, and ties that to the link button", () => {
    const html = row("player_match", "not_in_post");
    expect(html).toContain(
      "The post does not name this player. The AI may have guessed. Read the post before you link anyone.",
    );
    expect(html).not.toContain("could not be confidently matched");
    const id = html.match(/id="(mod-m-reason)"/)?.[1];
    expect(id).toBeDefined();
    const button = html.match(/<button[^>]*>Link <!-- -->Jalin Hyatt|<button[^>]*>Link Jalin Hyatt/)?.[0];
    expect(button).toContain(id);
  });

  it("says the same for a team", () => {
    expect(row("team_match", "not_in_post")).toContain("The post does not name this team.");
  });

  it("says when the post gives only part of a shared name", () => {
    expect(row("player_match", "shared_name")).toContain("The post gives only part of a name that other players share");
  });

  it("says when nothing was checked, for a player and a team", () => {
    expect(row("player_match", "lookup_failed")).toContain("The player may well exist.");
    expect(row("team_match", "lookup_failed")).toContain("The team may well exist.");
  });

  it("keeps the older wording for the other reasons and for older rows", () => {
    expect(row("player_match", "ambiguous")).toContain("More than one player has this name");
    expect(row("player_match", "no_match")).toContain("could not be confidently matched");
    expect(row("player_match", null)).toContain("could not be confidently matched");
  });
});

describe("what is left to do after a choice", () => {
  const waiting = "still being written";

  it("says to wait only when the post has no Relay yet", () => {
    expect(row("player_match", null, null)).toContain(waiting);
    for (const status of ["published", "hidden", "unknown"]) {
      expect(row("player_match", null, status)).not.toContain(waiting);
    }
    expect(row("player_match", null, "unknown")).toContain("could not be read");
  });

  it("says that a held Relay is hidden, with a link to publish it", () => {
    const html = row("player_match", "not_in_post", "hidden");
    expect(html).toContain("The Relay for this post is hidden. Linking a player does not publish it.");
    expect(html).toContain('href="/admin/brief-desk/relays"');
    expect(row("player_match", "not_in_post")).not.toContain("Relay for this post");
  });

  it.each([
    ["Link", "hidden", "Linked Jalin Hyatt (WR - NYG). The Relay is still hidden. Publish it from the Relays page."],
    ["Link", "published", "Linked Jalin Hyatt (WR - NYG)."],
    ["Dismiss", "hidden", "Dismissed (no link). The Relay is still hidden. Publish it from the Relays page."],
  ])("announces %s on a %s Relay and moves focus to the message", async (button, status, said) => {
    resolveMatch.mockResolvedValue({ ok: true });
    dismissMatch.mockResolvedValue({ ok: true });
    const container = await mount(manager("player_match", "not_in_post", status));
    await press(container, button);
    const message = container.querySelector("[role=status]");
    expect(message?.textContent).toBe(said);
    expect(fakeDocument.activeElement).toBe(message);
  });
});

describe("an item about a Relay", () => {
  const deletion = (over: Record<string, unknown>) =>
    renderToStaticMarkup(
      createElement(ModerationManager, {
        teams: [],
        items: [
          {
            type: "deletion" as const,
            id: "d",
            created_at: "2026-12-25T00:00:00Z",
            articleTitle: null,
            articleSlug: null,
            detail: "",
            post: null,
            ...over,
          },
        ],
      }),
    );
  const relay = { headline: "Hyatt is out", slug: "hyatt-is-out", status: "published" };

  it("names the Relay on a deleted post, with a link, and no article wording", () => {
    const html = deletion({ relay });
    expect(html).toContain('href="/brief/relay/hyatt-is-out"');
    expect(html).toContain("Hyatt is out");
    expect(html).toContain("Reject (keep Relay)");
    expect(html).not.toContain("article");
  });

  it("links a Relay that is not published to the manager", () => {
    const html = deletion({ relay: { ...relay, status: "hidden" } });
    expect(html).toContain("(hidden)");
    expect(html).toContain('href="/admin/brief-desk/relays"');
  });

  it("keeps the article wording for an item with an article", () => {
    const html = deletion({ articleTitle: "Old story", articleSlug: "old" });
    expect(html).toContain("Reject (keep article)");
    expect(html).toContain("Old story");
  });

  it("says when the Relay could not be read", () => {
    expect(deletion({ relayUnread: true })).toContain("could not be read");
  });

  it("names both on an item with an article and a Relay", () => {
    const html = deletion({ articleTitle: "Old story", articleSlug: "old", relay });
    expect(html).toContain('href="/brief/relay/hyatt-is-out"');
    expect(html).toContain("unpublish the article, retract the Relay");
    expect(html).toContain("Reject (keep article and Relay)");
  });

  it("says a Relay that could not be read is retracted too, and keeps Approve usable", () => {
    const html = deletion({ relayUnread: true });
    expect(html).toContain("retract the Relay if there is one");
    expect(html).toContain("Reject (keep as is)");
    expect(html).not.toContain("disabled");
  });

  it("mentions the Discord message when nothing is linked", () => {
    expect(deletion({})).toContain("mark its Discord message, if it has one, as retracted");
  });

  it("names the Relay on a name match", () => {
    const html = renderToStaticMarkup(
      createElement(ModerationManager, {
        teams: [],
        items: [
          {
            type: "player_match" as const,
            id: "m",
            created_at: "2026-12-25T00:00:00Z",
            rawName: "Jalin Hyatt",
            reason: null,
            candidates: [],
            articleTitle: null,
            articleSlug: null,
            articleReady: false,
            relayStatus: "published",
            relay,
            post: null,
          },
        ],
      }),
    );
    expect(html).toContain('href="/brief/relay/hyatt-is-out"');
  });
});
