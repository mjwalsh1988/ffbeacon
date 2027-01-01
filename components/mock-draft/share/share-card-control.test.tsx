import { active, click, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, buttonNames, everything, mount, tags } from "../room/room-test-dom";
import { ShareCardControl, type ShareCardControlProps } from "./share-card-control";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mock-draft/room-api", () => ({ roomApi: () => ({ post }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-client-link="true">
      {children}
    </a>
  ),
}));
vi.mock("@/components/copy-image-button", () => ({
  CopyImageButton: ({ imageHref, ariaLabel, linkFallback = true, prewarm = true }: { imageHref: string; ariaLabel: string; linkFallback?: boolean; prewarm?: boolean }) => (
    <button type="button" aria-label={ariaLabel} data-href={imageHref} data-fallback={String(linkFallback)} data-prewarm={String(prewarm)} />
  ),
}));
vi.mock("@/components/copy-link-button", () => ({
  CopyLinkButton: ({ href, ariaLabel }: { href: string; ariaLabel: string }) => (
    <button type="button" aria-label={ariaLabel} data-href={href} />
  ),
}));

const aboutText = () => tags("p").find((el) => el.textContent.startsWith("Makes a page"))!.textContent;
const TOKEN = "a".repeat(32);
const show = (over: Partial<ShareCardControlProps> = {}) =>
  mount(
    <ShareCardControl
      code="abcde12345"
      defaultName="Night Owls"
      initial={null}
      imageHref="/mock-draft/abcde12345/results/image?seat=2"
      imageDescription="The picture."
      {...over}
    />,
  );
const toggle = () => everything().find((el) => el.getAttribute("role") === "switch")!;
const status = () => everything().find((el) => el.getAttribute("role") === "status")!.textContent;
const links = () => tags("a").map((a) => a.getAttribute("href"));
const press = async (el: ReturnType<typeof toggle>) => {
  await act(async () => el.focus());
  await click(el);
};
const saved = (shownName = "Night Owls") => ({ ok: true, data: { token: TOKEN, shownName } });
const refusal = (code: string, message = "Server words.") => ({ ok: false, code, message });

beforeEach(() => {
  vi.useFakeTimers();
  post.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("starts off, with the private pictures and no public address", async () => {
  await show();
  expect(toggle().getAttribute("aria-checked")).toBe("false");
  expect(button("Public draft card")).toBe(toggle());
  expect(links()).toEqual([]);
  const pictures = everything().filter((el) => el.getAttribute("data-fallback"));
  expect(pictures.map((el) => el.getAttribute("data-href"))).toEqual([
    "/mock-draft/abcde12345/results/image?seat=2",
    "/mock-draft/abcde12345/results/image?seat=2&size=story",
  ]);
  // Only people in the room can open these, so their address is never handed out.
  expect(pictures.every((el) => el.getAttribute("data-fallback") === "false")).toBe(true);
  expect(buttonNames()).not.toContain("Save name");
});

it("turns on, says so once, keeps focus on the switch and shows the address", async () => {
  await show();
  post.mockResolvedValue(saved());
  await press(toggle());
  expect(post).toHaveBeenCalledWith("/share", { name: "Night Owls" });
  expect(toggle().getAttribute("aria-checked")).toBe("true");
  expect(active()).toBe(toggle());
  expect(status()).toBe("Public card is on. Anyone with the link can open it.");
  expect(links()).toEqual([`/draft-card/${TOKEN}`]);
  expect(button("Copy link: the web address of your public draft card").getAttribute("data-href")).toBe(`/draft-card/${TOKEN}`);
});

it("turns off, says the link is dead and takes the address away", async () => {
  await show({ initial: { token: TOKEN, shownName: "Owls" } });
  post.mockResolvedValue({ ok: true, data: null });
  await press(toggle());
  expect(post).toHaveBeenCalledWith("/share/off");
  expect(status()).toBe("Public card is off. The old link no longer works.");
  expect(active()).toBe(toggle());
  expect(links()).toEqual([]);
});

it.each([
  ["name_not_allowed", "That name cannot be used. Pick another."],
  ["failed", "That did not save. Try again."],
  ["rate_limited", "Server words."],
  ["no_answer", "We could not confirm that change. Reload this page to see the current setting."],
])("goes back and says why after %s", async (code, words) => {
  await show();
  post.mockResolvedValue(refusal(code));
  await press(toggle());
  expect(toggle().getAttribute("aria-checked")).toBe("false");
  expect(status()).toBe(words);
  expect(tags("input")[0].getAttribute("aria-invalid")).toBe(code === "name_not_allowed" ? "true" : null);
});

it("is never disabled, and sends one request for two presses", async () => {
  await show();
  let answer = (_: unknown) => {};
  post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await press(toggle());
  expect(toggle().getAttribute("aria-disabled")).toBe("true");
  expect(toggle().getAttribute("disabled")).toBeNull();
  await press(toggle());
  expect(post).toHaveBeenCalledTimes(1);
  await act(async () => answer(saved()));
  await tick();
  expect(toggle().getAttribute("aria-disabled")).toBe("false");
});

it("says when the setting did not load, and never shows it as off", async () => {
  await show({ initial: "failed" });
  expect(toggle()).toBeUndefined();
  expect(tags("p").map((p) => p.textContent)).toContain("Your public card setting did not load. Reload this page to change it.");
});

it("says everything the public card shows", async () => {
  await show();
  expect(tags("p").map((p) => p.textContent)).toContain(
    "Makes a page anyone can open with the link, with no account. It shows the name below, your grade, place, projected points, awards, steals and players, how each pick compared with the player's rank, and the draft's size, format and date. It does not show this room's name or anyone else in it.",
  );
});

it("opens the card as a new document, and draws its public pictures only when pressed", async () => {
  await show({ initial: { token: TOKEN, shownName: "Owls" } });
  // A client side step would leave Google's script running with this address in its history.
  expect(tags("a")[0].getAttribute("data-client-link")).toBeNull();
  const open = everything().filter((el) => el.getAttribute("data-href")?.startsWith("/api/og/draft-card/"));
  expect(open.map((el) => el.getAttribute("data-prewarm"))).toEqual(["false", "false"]);
});

it("lists only what the card will show", async () => {
  await show({ projected: false });
  expect(aboutText()).toContain("your grade, place, awards, steals");
  await unmount();
  await show({ projected: false, graded: false });
  expect(aboutText()).toContain("your awards, steals");
});
