/** A failed read is said, and handled rows can be found by search. */

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  error: null as { message: string } | null,
  filters: [] as unknown[][],
}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => {} }));
vi.mock("@/app/admin/signal-guide/actions", () => ({
  denySubmission: vi.fn(),
  deleteSubmission: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => {
      const builder: Record<string, unknown> = {
        then: (resolve: (v: unknown) => void) =>
          resolve({ data: h.error ? null : h.rows, error: h.error }),
      };
      for (const method of ["select", "eq", "neq", "order", "range"]) {
        builder[method] = (...args: unknown[]) => {
          if (method === "eq" || method === "neq") h.filters.push([method, ...args]);
          return builder;
        };
      }
      return builder;
    },
  }),
}));

import Page from "./page";

const draw = async (params: { view?: string }) =>
  renderToStaticMarkup(await Page({ searchParams: Promise.resolve(params) }));

const row = (id: string, name: string) => ({
  id,
  name,
  email: `${name.toLowerCase()}@example.com`,
  question: "Hello",
  page_key: "about",
  kind: "message",
  status: "denied",
  created_at: "2026-01-02T12:00:00Z",
  resolved_at: "2026-01-03T12:00:00Z",
  updated_at: "2026-01-03T12:00:00Z",
});

beforeEach(() => {
  h.rows = [row("1", "Ana"), row("2", "Ben")];
  h.error = null;
  h.filters.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("submissions page", () => {
  it("says the list could not be loaded, not that it is empty", async () => {
    h.error = { message: "down" };
    const html = await draw({});
    expect(html).toContain("The messages could not be loaded. Reload to try again.");
    expect(html).not.toContain("Nothing is waiting");
  });

  it("reads handled rows and offers a search that stays out of the address", async () => {
    const html = await draw({ view: "handled" });
    expect(h.filters).toContainEqual(["neq", "status", "pending"]);
    expect(html).toContain("Handled Jan 3, 2026");
    expect(html).toContain('type="search"');
    expect(html).not.toContain("<form");
    expect(html).not.toContain('name="q"');
  });

  it("does not call an accepted question with no answer published", async () => {
    h.rows = [{ ...row("1", "Ana"), kind: "question", status: "accepted", resolved_entry_id: null }];
    const html = await draw({ view: "handled" });
    expect(html).toContain("no linked answer");
    expect(html).not.toContain("Published Jan");
  });
});
