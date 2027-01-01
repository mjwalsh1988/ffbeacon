import "@/app/tools/trade-calculator/characterization-dom";
import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { click, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { readFileSync } from "node:fs";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CardHostProvider } from "./card-host";
import { button, everything, hasButton, player, rookiePick, taken, text } from "./draft/draft-fixtures";
import { DraftButton, EntryPhoto, NflLine, PlayerNameButton, QueueButton } from "./player-parts";
import { RoomAnnouncerProvider } from "./room-announcer";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("opens the player card by name, and closes it", async () => {
  await mount(
    <CardHostProvider
      playerCard={(id, close) => (
        <button type="button" onClick={close}>{`Card ${id}`}</button>
      )}
      memberCard={() => null}
    >
      <PlayerNameButton entry={player(1)} />
      <PlayerNameButton entry={rookiePick(2)} />
    </CardHostProvider>,
  );
  expect(button("Player 1").getAttribute("aria-haspopup")).toBe("dialog");
  expect(text()).toContain("2027 Rookie Pick 1.02");
  expect(everything().filter((el) => el.nodeName === "BUTTON")).toHaveLength(1);
  await click(button("Player 1"));
  await click(button("Card p:1"));
  expect(hasButton("Card p:1")).toBe(false);
});

it("is plain text with no card host", async () => {
  await mount(<PlayerNameButton entry={player(1)} />);
  expect(hasButton("Player 1")).toBe(false);
  expect(text()).toContain("Player 1");
});

it("names a free agent, and draws a pick number box out of the speech tree", async () => {
  await mount(
    <>
      <NflLine code={null} />
      <EntryPhoto entry={rookiePick(1)} size={48} />
    </>,
  );
  expect(text()).toContain("Free agent");
  const box = everything().find((el) => el.textContent === "1.01" && el.nodeName === "SPAN");
  expect(box?.getAttribute("aria-hidden")).toBe("true");
});

it("announces instead of drafting when blocked, and ignores presses while busy", async () => {
  const onPress = vi.fn();
  const onBlocked = vi.fn();
  await mount(
    <RoomAnnouncerProvider>
      <DraftButton name="A" allowed={false} busy={false} reasonId="r" onPress={onPress} onBlocked={onBlocked} />
      <DraftButton name="B" allowed busy reasonId="r" onPress={onPress} onBlocked={onBlocked} />
    </RoomAnnouncerProvider>,
  );
  const blocked = button("Draft A");
  expect(blocked.getAttribute("aria-disabled")).toBe("true");
  expect(blocked.getAttribute("aria-describedby")).toBe("r");
  expect(blocked.hasAttribute("disabled")).toBe(false);
  await click(blocked);
  await click(button("Drafting B"));
  expect(onBlocked).toHaveBeenCalledTimes(1);
  expect(onPress).not.toHaveBeenCalled();
});

it("says what a press of the queue button does, and holds every label at one width", async () => {
  const onToggle = vi.fn();
  function Host() {
    const [queued, setQueued] = useState(false);
    return (
      <QueueButton
        name="A"
        queued={queued}
        onToggle={() => {
          onToggle();
          setQueued(!queued);
        }}
      />
    );
  }
  await mount(<Host />);
  const add = button("Add A to queue");
  const labels = () => add.all().filter((el) => el.hasAttribute("data-label")).map((el) => el.textContent.trim());
  expect(labels()).toEqual(["+ Queue", "Queued", "Remove"]);
  expect(add.all().find((el) => el.textContent === "+")?.getAttribute("aria-hidden")).toBe("true");
  expect(add.hasAttribute("data-queued")).toBe(false);
  await act(async () => add.focus());
  await click(add);
  // The same button, still focused. Only the queue changes its spoken name.
  expect(button("Queued. Press to remove A from queue.")).toBe(add);
  expect(fakeDocument.activeElement).toBe(add);
  expect(labels()).toEqual(["+ Queue", "Queued", "Remove"]);
  expect(add.hasAttribute("data-queued")).toBe(true);
  expect(add.hasAttribute("aria-pressed")).toBe(false);
  await click(add);
  expect(button("Add A to queue")).toBe(add);
  expect(onToggle).toHaveBeenCalledTimes(2);
});

it("turns a queued button to Remove under a mouse or the keyboard, and not on touch", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const at = css.indexOf("@media (hover: hover) and (pointer: fine) {\n    .ss-btn-queue");
  expect(at).toBeGreaterThan(0);
  const end = css.indexOf("\n  }\n", at);
  // Every hover rule is inside the query for a mouse. Some phones say they can hover.
  expect(css.slice(at, end)).toContain(".ss-btn-queue[data-queued]:hover");
  expect(css.slice(0, at) + css.slice(end)).not.toContain(".ss-btn-queue[data-queued]:hover");
  expect(css).toContain('.ss-btn-queue[data-queued]:focus-visible > [data-label="remove"]');
});

it("numbers a saved rookie pick from its caller, never from its draft round", async () => {
  await mount(<PlayerNameButton entry={taken(rookiePick(1), 31, 3)} number="1.04" />);
  expect(text()).toContain("2027 Rookie Pick 1.04");
  expect(text()).not.toContain("undefined");
});
