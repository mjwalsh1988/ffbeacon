/** A half-finished delivery offers "Publish again" and no other way to send. */

import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), unstable_rethrow: vi.fn() }));
vi.mock("@/app/admin/orders/actions", () => ({}));
vi.mock("./attachment-uploader", () => ({ AttachmentUploader: () => null }));
vi.mock("@/components/slide-up-dialog", () => ({ SlideUpDialog: () => null }));

const { DeliverableEditor } = await import("./deliverable-editor");

const draw = (unfinished: boolean) =>
  renderToStaticMarkup(
    <DeliverableEditor
      orderId="o1"
      deliverables={[{ id: "s", kind: "section", title: "T", body: "b", status: "draft" } as never]}
      disputeOpen={false}
      delivered={!unfinished}
      everDelivered={!unfinished}
      unfinished={unfinished}
      paid
    />,
  );

it("names the button Publish again and says why", () => {
  const html = draw(true);
  expect(html).toMatch(/<button[^>]*aria-describedby="publish-unfinished"[^>]*min-h-11[^>]*>Publish again</);
  expect(html).toContain('id="publish-unfinished"');
  expect(html).not.toContain("Save changes");
  expect(html).not.toContain("Re-send the delivery email");
});

it("is unchanged for a recorded delivery", () => {
  const html = draw(false);
  expect(html).toContain("Save changes");
  expect(html).toContain("Re-send the delivery email");
  expect(html).not.toContain("Publish again");
});
