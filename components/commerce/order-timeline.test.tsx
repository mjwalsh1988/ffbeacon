import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OrderTimeline } from "./order-timeline";

describe("order timeline", () => {
  const draw = (unread: boolean) =>
    renderToStaticMarkup(<OrderTimeline events={[]} messages={[]} unread={unread} />);

  it("says when part of the history did not load", () => {
    expect(draw(true)).toContain("Some of this history could not be loaded just now.");
    expect(draw(false)).not.toContain("could not be loaded");
  });
});

it("leaves off a message whose email did not go out", () => {
  const message = (id: string, status: string) => ({
    id,
    order_id: "o",
    subject: `Subject ${id}`,
    body_text: "Body",
    status,
    created_at: "2026-12-01T12:00:00Z",
    sent_by: null,
    resend_message_id: null,
    error: null,
  });
  const draw = (messages: ReturnType<typeof message>[]) =>
    renderToStaticMarkup(<OrderTimeline events={[]} messages={messages as never} />);
  const html = draw([message("a", "sent"), message("b", "failed"), message("c", "skipped")]);
  expect(html).toContain("Subject a");
  expect(html).not.toContain("Subject b");
  expect(html).not.toContain("Subject c");
  expect(draw([message("b", "failed")])).not.toContain("Messages from FF Beacon");
});
