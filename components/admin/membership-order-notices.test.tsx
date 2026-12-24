import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MembershipNotice } from "@/app/admin/orders/membership-order-reads";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/admin/orders/actions", () => ({ sendLatePaymentEmailAction: vi.fn() }));

const { MembershipOrderNotices } = await import("./membership-order-notices");

const notice: MembershipNotice = {
  id: "no_access",
  kind: "no_access",
  title: "This order is paid, but it gave no access",
  note: "Grant the access by hand.",
  created_at: "2027-05-15T16:00:00Z",
  onMemberPage: true,
};
const html = (notices: MembershipNotice[] | null, userId: string | null = "u1") =>
  renderToStaticMarkup(
    <MembershipOrderNotices orderId="o1" userId={userId} notices={notices} late={null} />,
  );

describe("MembershipOrderNotices", () => {
  it("says what is wrong and links to the page that settles it", () => {
    const out = html([notice]);
    expect(out).toContain(notice.title);
    expect(out).toContain(notice.note);
    expect(out).toContain('href="/admin/membership/u1"');
  });

  it("links nowhere for a deleted account or a plain warning", () => {
    expect(html([notice], null)).not.toContain("href");
    expect(html([{ ...notice, onMemberPage: undefined }])).not.toContain("href");
  });

  it("says when the notices could not be read, and nothing when there are none", () => {
    expect(html(null)).toContain("could not be loaded");
    expect(html([])).toBe("");
  });
});
