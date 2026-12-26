import {
  fakeDocument,
  FakeElement,
  FakeEvent,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerOr, LOST, OUTCOME_UNKNOWN } from "./lost-connection";

/** A save with no answer keeps the form and says so, instead of the error page. */

const actions = vi.hoisted(() => ({
  toggleSource: vi.fn(),
  setDefaultSource: vi.fn(),
  moveSource: vi.fn(),
  revokeOtherSessions: vi.fn(),
  denySubmission: vi.fn(),
  deleteSubmission: vi.fn(),
}));

vi.mock("@/app/admin/beacon/actions", () => actions);
vi.mock("@/app/admin/signal-guide/actions", () => actions);
vi.mock("@/app/my-beacon/account/actions", () => actions);
// The real Link wants browser globals the stand-in DOM does not have.
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const { SourcesManager } = await import("@/components/admin/sources-manager");
const { GuideSubmissionsManager } = await import("@/components/admin/guide-submissions-manager");
const { SessionsList } = await import("@/app/my-beacon/account/sessions-list");

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

let unmount: (() => Promise<void>) | null = null;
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
const press = (root: FakeElement, text: RegExp) => {
  const found = root.querySelectorAll("button").find((b) => text.test(b.textContent));
  if (!found) throw new Error(`no button ${text}`);
  return act(async () => {
    found.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 60));
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
  vi.restoreAllMocks();
});

describe("answerOr", () => {
  it("passes an answer through and replaces a lost one", async () => {
    expect(await answerOr(async () => ({ ok: true as const }), LOST)).toEqual({ ok: true });
    expect(await answerOr(offline, LOST)).toEqual({ ok: false, error: OUTCOME_UNKNOWN });
  });

  it("lets a redirect through", async () => {
    await expect(answerOr(async () => redirect("/login"), LOST)).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
  });
});

describe("forms with no connection", () => {
  it("keeps the session list and says the answer did not arrive", async () => {
    actions.revokeOtherSessions.mockImplementation(offline);
    const session = {
      created_at: null,
      updated_at: null,
      refreshed_at: null,
      not_after: null,
      user_agent: null,
    };
    const root = await mount(
      <SessionsList
        sessions={[
          { ...session, id: "a", is_current: true },
          { ...session, id: "b", is_current: false },
        ]}
      />,
    );
    await press(root, /Sign out other sessions/);
    expect(root.querySelector("[role=alert]")?.textContent).toBe(OUTCOME_UNKNOWN);
  });

  it("puts a denied question back in the queue", async () => {
    actions.denySubmission.mockImplementation(offline);
    const root = await mount(
      <GuideSubmissionsManager
        initial={[
          {
            id: "1",
            name: "Ana",
            email: null,
            question: "What is WAR?",
            page_key: "p",
            pageTitle: "Page",
            createdAtLabel: "today",
            isMessage: false,
            formUnknown: false,
            handledLabel: null,
          },
        ]}
        emptyText="Nothing is waiting."
      />,
    );
    await press(root, /^Deny$/);
    expect(root.textContent).toContain("What is WAR?");
    expect(root.textContent).toContain(`Could not deny: ${OUTCOME_UNKNOWN}`);
  });

  it("puts the default source back", async () => {
    actions.setDefaultSource.mockImplementation(offline);
    const root = await mount(
      <SourcesManager
        sources={[
          { slug: "a", display_name: "A", is_active: true, is_default: true, priority: 1 },
          { slug: "b", display_name: "B", is_active: true, is_default: false, priority: 2 },
        ]}
      />,
    );
    await press(root, /^Set as default$/);
    expect(root.textContent).toContain(`Failed to set B as default: ${OUTCOME_UNKNOWN}`);
    expect(root.textContent).toContain("Set as default");
  });
});
