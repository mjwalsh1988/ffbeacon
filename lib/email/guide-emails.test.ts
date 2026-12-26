/** The confirmation goes to an unproved address, so it repeats nothing typed. */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildAdminNotificationEmail,
  buildAskerConfirmationEmail,
  buildPublishedAnswerEmail,
} from "./guide-emails";

const data = (pageKey: string, kind: "question" | "message" = "question") => ({
  name: "Zebulon Quux",
  email: "victim@example.com",
  question: "visit http://scam.example now",
  pageKey,
  kind,
});

describe("guide emails", () => {
  it.each([
    ["contact", "message"],
    ["about", "question"],
  ] as const)("repeats no name or message on %s", (pageKey, kind) => {
    const mail = buildAskerConfirmationEmail(data(pageKey, kind));
    for (const body of [mail.html, mail.text]) {
      expect(body).not.toContain("Zebulon");
      expect(body).not.toContain("scam.example");
    }
    expect(mail.text).toContain("Thanks. We got your");
  });

  it("words a confirmation by the form used, not the page", () => {
    expect(buildAskerConfirmationEmail(data("about")).text).toContain(
      "We read every question. If we publish an answer, we will email it to you.",
    );
    expect(buildAskerConfirmationEmail(data("about", "message")).text).toContain(
      "We got your message.",
    );
  });

  it("sends the published answer, escaped, and says where it is", () => {
    const mail = buildPublishedAnswerEmail({
      answer: "Use <b> tags\nnever",
      pageTitle: "Rankings",
      onEveryPage: false,
    });
    expect(mail.html).toContain("Use &lt;b&gt; tags<br />never");
    expect(mail.text).toContain("Use <b> tags\nnever");
    expect(mail.text).toContain("on the Rankings page of FF Beacon.");
  });

  it("still gives the team both", () => {
    const mail = buildAdminNotificationEmail({ ...data("contact", "message"), reviewUrl: "https://x" });
    expect(mail.text).toContain("Zebulon Quux");
    expect(mail.text).toContain("scam.example");
  });
});
