import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { eventWords } from "./event-words";

const event = (kind: string, data: unknown = {}, note: string | null = null) => ({
  kind,
  title: "Stored title",
  note,
  data,
});

describe("eventWords", () => {
  it("names both plans of a requested change and does not say it went through", () => {
    const words = eventWords(event("plan_change_asked", { from: "yearly", to: "season" }));
    expect(words.title).toBe("Plan change requested: Yearly to Season pass");
    expect(words.note).toContain("the request only");
  });

  it("says a refund is finished", () => {
    expect(eventWords(event("revoke_completed")).title).toBe(
      "Refund finished: the membership from the refunded order is fully removed",
    );
  });

  it("puts a corrected status in words", () => {
    const words = eventWords(event("renewal_corrected", { from: "active", to: "past_due" }));
    expect(words.title).toBe('Renewal status corrected from "active" to "payment declined"');
    expect(words.note).toContain("Check that the Stripe webhook");
  });

  it("still reads well when the details are missing or unknown", () => {
    expect(eventWords(event("plan_change_asked", null)).title).toBe("Plan change requested");
    expect(eventWords(event("renewal_corrected", { from: "new_status", to: "active" })).title).toBe(
      "Renewal status corrected",
    );
  });

  it("leaves every other event as stored", () => {
    expect(eventWords(event("note", {}, "asked"))).toEqual({ title: "Stored title", note: "asked" });
  });
});
