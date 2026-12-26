/** The confirmation goes to an unproved address, so it repeats nothing typed. */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildAdminNotificationEmail, buildAskerConfirmationEmail } from "./guide-emails";

const data = (pageKey: string) => ({
  name: "Zebulon Quux",
  email: "victim@example.com",
  question: "visit http://scam.example now",
  pageKey,
});

describe("guide emails", () => {
  it.each(["contact", "trade-calculator"])("repeats no name or message on %s", (pageKey) => {
    const mail = buildAskerConfirmationEmail(data(pageKey));
    for (const body of [mail.html, mail.text]) {
      expect(body).not.toContain("Zebulon");
      expect(body).not.toContain("scam.example");
    }
    expect(mail.text).toContain("Thanks. We got your");
  });

  it("still gives the team both", () => {
    const mail = buildAdminNotificationEmail({ ...data("contact"), reviewUrl: "https://x" });
    expect(mail.text).toContain("Zebulon Quux");
    expect(mail.text).toContain("scam.example");
  });
});
