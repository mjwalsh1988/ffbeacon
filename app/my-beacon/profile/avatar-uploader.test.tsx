/** A failed upload or cleanup never costs a member the picture they have. */

import { fakeDocument, FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, fire, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  calls: [] as string[],
  uploadError: null as Error | null,
  removeError: null as Error | null,
  redraw: vi.fn(),
  uploaded: vi.fn(),
  removed: vi.fn(),
  saved: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/image-with-fallback", () => ({ ImageWithFallback: () => null }));
vi.mock("@/lib/avatar-image", () => ({ redrawAvatar: h.redraw }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u" } } }) },
    storage: {
      from: () => ({
        upload: async (path: string, body: Blob) => {
          h.calls.push("upload");
          h.uploaded(path, body);
          return { error: h.uploadError };
        },
        list: async () => ({
          data: [{ name: "old.jpg" }, { name: h.uploaded.mock.calls[0]?.[0]?.slice(2) }].filter(
            (f) => f.name,
          ),
          error: null,
        }),
        remove: async (paths: string[]) => {
          h.calls.push("remove");
          h.removed(paths);
          return { error: h.removeError };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "signed" } }),
      }),
    },
    from: () => ({
      upsert: async (row: { avatar_path: string | null }) => {
        h.calls.push("save");
        h.saved(row.avatar_path);
        return { error: null };
      },
    }),
  }),
}));

const { AvatarUploader } = await import("./avatar-uploader");

const picture = new Blob(["small"], { type: "image/webp" });
const all = () => fakeDocument.body.all();
const text = () => fakeDocument.body.textContent;

async function choose() {
  const input = all().find((el) => el.getAttribute("type") === "file") as FakeElement;
  Object.assign(input, { files: [{ type: "image/gif", size: 10 }] });
  await fire(input, "change");
  await tick(20);
}

beforeEach(async () => {
  vi.useFakeTimers();
  h.calls.length = 0;
  h.uploadError = null;
  h.removeError = null;
  h.redraw.mockReset().mockResolvedValue(picture);
  h.uploaded.mockClear();
  h.removed.mockClear();
  h.saved.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await mount(<AvatarUploader initialAvatarUrl="current" />);
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("AvatarUploader", () => {
  it("uploads the redrawn picture, saves it, then removes only the old file", async () => {
    await choose();
    const [path, body] = h.uploaded.mock.calls[0];
    expect(body).toBe(picture);
    expect(path).toMatch(/^u\/avatar-\d+\.webp$/);
    expect(h.calls).toEqual(["upload", "save", "remove"]);
    expect(h.removed).toHaveBeenCalledWith(["u/old.jpg"]);
    expect(text()).toContain("Avatar updated.");
  });

  it("removes nothing when the upload fails", async () => {
    h.uploadError = new Error("weak signal");
    await choose();
    expect(h.calls).toEqual(["upload"]);
    expect(text()).toContain("We could not upload your avatar.");
  });

  it("still reports success when the cleanup fails", async () => {
    h.removeError = new Error("storage");
    await choose();
    expect(text()).toContain("Avatar updated.");
  });

  it("says the file was not deleted and offers to try again", async () => {
    const byName = (name: string) =>
      all().find((el) => el.nodeName === "BUTTON" && accessibleName(el) === name);
    h.removeError = new Error("storage");
    await click(byName("Remove")!);
    await tick(20);
    expect(text()).not.toContain("Avatar removed.");
    expect(text()).toContain("Your photo is no longer shown, but the file could not be deleted.");
    h.removeError = null;
    await click(byName("Delete the file")!);
    await tick(20);
    expect(text()).toContain("Avatar removed.");
    expect(byName("Delete the file")).toBeUndefined();
  });

  it("never uploads the original when it cannot be redrawn", async () => {
    h.redraw.mockRejectedValue(new Error("bad file"));
    await choose();
    expect(h.calls).toEqual([]);
    expect(text()).toContain("We could not read that image. Try a different one, or a newer browser.");
  });

  it("clears the saved path before deleting the file", async () => {
    const remove = all().find((el) => el.nodeName === "BUTTON" && accessibleName(el) === "Remove")!;
    await click(remove);
    await tick(20);
    expect(h.calls).toEqual(["save", "remove"]);
    expect(h.saved).toHaveBeenCalledWith(null);
    expect(text()).toContain("Avatar removed.");
  });

  it("says a GIF is saved as a still picture", () => {
    expect(text()).toContain("An animated GIF is saved as a still picture.");
  });
});
