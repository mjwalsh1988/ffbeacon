import { describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async () => ({ ok: true, id: "e" })));
vi.mock("./send", () => ({ sendEmail: send }));

import { sendCronHealthEmail } from "./cron-health-emails";

describe("the email about a killed run", () => {
  it("claims neither that the row is still running nor that it was closed", async () => {
    await sendCronHealthEmail({
      missed: [],
      stalled: [{ name: "cron-health", startedAt: "2026-12-25T16:00:00Z", count: 1 }],
    });
    const [mail] = send.mock.calls[0] as unknown as [{ subject: string; text: string; html: string }];
    expect(mail.subject).toBe("FF Beacon: a scheduled job never finished");
    expect(mail.html).toContain("killed before it could report a result.");
    expect(mail.html + mail.text).not.toMatch(/still marked running|recorded as failed/);
  });
});
