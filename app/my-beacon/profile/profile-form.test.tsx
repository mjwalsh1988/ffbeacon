import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ saveProfile: async () => ({ ok: true }) }));

import { ProfileForm } from "./profile-form";

const NOTE = "People in a mock draft room with you can see your bio.";
const html = (mockDrafts: boolean) =>
  renderToStaticMarkup(
    <ProfileForm
      initialFirstName=""
      initialLastName=""
      initialDisplayName=""
      initialBio=""
      mockDrafts={mockDrafts}
    />,
  );

describe("the bio field", () => {
  it("says nothing about mock drafts while they are off", () => {
    expect(html(false)).not.toContain(NOTE);
    expect(html(false)).not.toMatch(/<textarea[^>]*aria-describedby/);
  });

  it("is described by the line that says who sees the bio", () => {
    const page = html(true);
    const id = page.match(/<textarea[^>]*aria-describedby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(page).toContain(`<p id="${id}" class="mt-1 text-sm text-ink-subtle">${NOTE}</p>`);
  });
});
