/** A contact message has no way to be published. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/admin/signal-guide/actions", () => ({
  denySubmission: vi.fn(),
  deleteSubmission: vi.fn(),
}));

import {
  GuideSubmissionsManager,
  searchSubmissions,
  type SubmissionRow,
} from "./guide-submissions-manager";

const row = (over: Partial<SubmissionRow>): SubmissionRow => ({
  id: "1",
  name: "Ana",
  email: "ana@example.com",
  question: "Hello",
  page_key: "contact",
  pageTitle: "Contact",
  createdAtLabel: "today",
  isMessage: true,
  formUnknown: false,
  handledLabel: null,
  ...over,
});

const draw = (over: Partial<SubmissionRow>) =>
  renderToStaticMarkup(<GuideSubmissionsManager initial={[row(over)]} emptyText="None." />);

describe("GuideSubmissionsManager", () => {
  it("offers a reply and handled, never publishing, for a message", () => {
    const html = draw({});
    expect(html).toContain("Reply by email");
    expect(html).toContain("Mark as handled");
    expect(html).not.toContain("Accept");
    expect(html).not.toContain("?submission=");
  });

  it("offers accept and deny for a guide question", () => {
    const html = draw({ isMessage: false, page_key: "rankings" });
    expect(html).toContain("?submission=1");
    expect(html).toContain("Deny");
  });

  it("says a row with no recorded form is not deleted automatically", () => {
    const note = "This one is not deleted automatically. Delete it when you are done with it.";
    expect(draw({ formUnknown: true })).toContain(note);
    expect(draw({ formUnknown: true, handledLabel: "Handled today" })).toContain(note);
    expect(draw({})).not.toContain(note);
  });

  it("searches name, email and message, in any case", () => {
    const rows = [row({}), row({ id: "2", name: "Ben", email: null, question: "Trade help" })];
    expect(searchSubmissions(rows, " ANA@EXAMPLE ").map((r) => r.id)).toEqual(["1"]);
    expect(searchSubmissions(rows, "trade").map((r) => r.id)).toEqual(["2"]);
    expect(searchSubmissions(rows, "")).toHaveLength(2);
  });

  it("offers only delete (and a reply to a message) once handled", () => {
    const html = draw({ handledLabel: "Handled today" });
    expect(html).toContain("Delete");
    expect(html).not.toContain("Mark as handled");
  });
});
