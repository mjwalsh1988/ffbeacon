/** A contact message is never published, and an answer is emailed once. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  submission: null as Record<string, unknown> | null,
  claimError: null as { message: string } | null,
  claimed: false,
  status: "pending",
  insertFails: false,
  backFails: false,
  inserts: [] as unknown[],
  updates: [] as Array<{ values: Record<string, unknown>; filters: unknown[][] }>,
  send: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => {} }));
vi.mock("@/lib/email/send", () => ({ sendEmail: h.send }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let values: Record<string, unknown> | null = null;
      let inserted = false;
      const filters: unknown[][] = [];
      const builder: Record<string, unknown> = {};
      const result = () => {
        if (values) {
          h.updates.push({ values, filters });
          if ("answer_email_claimed_at" in values) {
            if (h.claimError) return { data: null, error: h.claimError };
            const data = h.claimed ? [] : [{ id: "s1" }];
            h.claimed = true;
            return { data, error: null };
          }
          // Moving a row off pending only works while it is pending.
          if (filters.some((f) => f[1] === "status")) {
            if (h.status !== "pending") return { data: [], error: null };
            h.status = String(values.status);
            return { data: [{ id: "s1" }], error: null };
          }
          if (values.status === "pending" && h.backFails) {
            return { data: null, error: { message: "down" } };
          }
          if (values.status) h.status = String(values.status);
          return { data: null, error: null };
        }
        if (inserted) {
          return h.insertFails
            ? { data: null, error: { message: "no" } }
            : { data: { id: "e1" }, error: null };
        }
        if (table === "guide_question_submissions") return { data: h.submission, error: null };
        if (table === "guide_pages") return { data: { id: "p1" }, error: null };
        return { data: null, error: null };
      };
      for (const m of ["select", "order", "limit"]) builder[m] = () => builder;
      for (const m of ["eq", "is"]) {
        builder[m] = (...args: unknown[]) => {
          filters.push([m, ...args]);
          return builder;
        };
      }
      builder.insert = (row: unknown) => {
        inserted = true;
        h.inserts.push(row);
        return builder;
      };
      builder.update = (next: Record<string, unknown>) => {
        values = next;
        return builder;
      };
      builder.single = async () => result();
      builder.maybeSingle = async () => result();
      builder.then = (resolve: (v: unknown) => void) => resolve(result());
      return builder;
    },
  }),
}));

import { createEntryFromSubmission, denySubmission } from "./actions";

const input = { kind: "question" as const, heading: "Q?", body: "The answer.", isGlobal: false };
const accept = () => createEntryFromSubmission("s1", "rankings", input);

beforeEach(() => {
  h.submission = {
    id: "s1",
    status: "pending",
    page_key: "rankings",
    kind: "question",
    email: "a@example.com",
  };
  h.status = "pending";
  h.insertFails = false;
  h.backFails = false;
  h.claimError = null;
  h.claimed = false;
  h.inserts.length = 0;
  h.updates.length = 0;
  h.send.mockReset().mockResolvedValue({ ok: true, id: "x" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("createEntryFromSubmission", () => {
  it.each([
    ["message", "That is a contact message, so it cannot be published."],
    [null, "It is not known which form sent this, so it cannot be published."],
  ])("refuses a row of kind %s", async (kind, error) => {
    h.submission = { ...h.submission, page_key: "about", kind };
    expect(await accept()).toEqual({ ok: false, error });
    expect(h.inserts).toHaveLength(0);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("publishes a guide question asked on About", async () => {
    h.submission = { ...h.submission, page_key: "about" };
    expect(await accept()).toMatchObject({ ok: true, email: "sent" });
  });

  it("puts the question back when the entry cannot be saved", async () => {
    h.insertFails = true;
    expect(await accept()).toMatchObject({ ok: false });
    expect(h.status).toBe("pending");
    expect(h.send).not.toHaveBeenCalled();
  });

  it("says where the question is when it cannot be put back either", async () => {
    h.insertFails = true;
    h.backFails = true;
    expect(await accept()).toEqual({
      ok: false,
      error:
        "The answer was not published, and the question could not be put back in the waiting list. Find it under handled.",
    });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("publishes and emails once when accepted twice at the same moment", async () => {
    const results = await Promise.all([accept(), accept()]);
    expect(h.inserts).toHaveLength(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0]).toMatchObject({ to: "a@example.com" });
    expect(h.send.mock.calls[0][0].text).toContain("The answer.");
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, error: "That question was already handled." },
    ]);
    const claim = h.updates.find((u) => "answer_email_claimed_at" in u.values);
    expect(claim?.filters).toContainEqual(["is", "answer_email_claimed_at", null]);
  });

  it("sends nothing without an address", async () => {
    h.submission = { ...h.submission, email: null };
    expect(await accept()).toMatchObject({ ok: true, email: "none" });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("sends nothing when the claim fails, and says so", async () => {
    h.claimError = { message: "no column" };
    expect(await accept()).toMatchObject({ ok: true, email: "failed" });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("reports an email the provider did not take", async () => {
    h.send.mockResolvedValue({ ok: false, skipped: true });
    expect(await accept()).toMatchObject({ ok: true, email: "failed" });
  });
});

describe("denySubmission", () => {
  it("stamps when the row was handled, and only a waiting row", async () => {
    expect(await denySubmission("s1")).toEqual({ ok: true });
    expect(h.updates[0].values).toMatchObject({ status: "denied" });
    expect(h.updates[0].values.resolved_at).toEqual(expect.any(String));
    expect(h.updates[0].filters).toContainEqual(["eq", "status", "pending"]);
  });

  it("says so when nothing was waiting to close", async () => {
    h.status = "accepted";
    expect(await denySubmission("s1")).toEqual({
      ok: false,
      error: "That was already handled. Reload to see it.",
    });
  });
});
