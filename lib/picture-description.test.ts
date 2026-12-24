import { afterEach, describe, expect, it, vi } from "vitest";
import { encodePictureDescription, fetchPicture, PICTURE_DESCRIPTION_HEADER } from "./picture-description";

const answer = (headers: Record<string, string>, status = 200) => {
  const fetched = vi.fn(async (_url: string, _init: RequestInit) => new Response("img", { status, headers }));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
const PNG = { "Content-Type": "image/png" };

afterEach(() => vi.unstubAllGlobals());

describe("fetchPicture", () => {
  it("hands back the route's own words, whatever letters are in them", async () => {
    const words = "Los Ca\u00f1ones: only the overall grade, 7.3 of 10.";
    const header = encodePictureDescription(words);
    expect(header).toMatch(/^[\x20-\x7e]+$/);
    answer({ ...PNG, [PICTURE_DESCRIPTION_HEADER]: header });
    expect((await fetchPicture("/p", 1000)).description).toBe(words);
  });

  it("never takes a picture past its age from the browser's cache", async () => {
    const fetched = answer(PNG);
    await fetchPicture("/p", 1000);
    expect(fetched.mock.calls[0][1].cache).toBe("default");
  });

  it("has no words when the route sends none, or sends broken ones", async () => {
    answer(PNG);
    expect((await fetchPicture("/p", 1000)).description).toBeNull();
    answer({ ...PNG, [PICTURE_DESCRIPTION_HEADER]: "%E0%A4%A" });
    expect((await fetchPicture("/p", 1000)).description).toBeNull();
  });

  it("refuses an error and anything that is not a picture", async () => {
    answer(PNG, 500);
    await expect(fetchPicture("/p", 1000)).rejects.toThrow();
    answer({ "Content-Type": "text/html" });
    await expect(fetchPicture("/p", 1000)).rejects.toThrow();
  });
});

describe("encodePictureDescription", () => {
  it("drops half of a split emoji, which cannot be encoded", () => {
    expect(encodePictureDescription("Owls \ud83c")).toBe("Owls%20");
  });
});
