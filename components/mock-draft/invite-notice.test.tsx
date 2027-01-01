import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { InviteNotice } from "./invite-notice";

it("asks a visitor to sign in and brings them back to the room", () => {
  const html = renderToStaticMarkup(<InviteNotice code="abc123xyz9" />);
  expect(html).toContain("You have been invited to a mock draft on FF Beacon.");
  expect(html.match(/href="\/login\?next=%2Fmock-draft%2Fabc123xyz9"/g)).toHaveLength(2);
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).toContain("You will come back to this page after you sign in.");
});

it("never puts a hostile code in a link", () => {
  const html = renderToStaticMarkup(<InviteNotice code="//evil.com" />);
  expect(html).not.toContain("evil.com");
  expect(html).not.toContain("come back");
  expect(html.match(/href="\/login"/g)).toHaveLength(2);
});
