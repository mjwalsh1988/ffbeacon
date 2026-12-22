/**
 * Pins the FAAB panel's username form: its exact markup in every state and what
 * a submit sends. Written against the inline JSX, before the form was moved into
 * components/sleeper-handle/sleeper-username-form.tsx, and unchanged since.
 */
import {
  FakeElement,
  FakeInput,
  FakeText,
  type FakeNode,
} from "../trade-calculator/characterization-dom";
import {
  all,
  byRole,
  click,
  fire,
  mount,
  tick,
  type,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeaguePanel } from "./league-panel";
import { connectSleeperLeagues } from "./actions";
import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import type { HandleGateState } from "@/lib/sleeper-handle/types";

vi.mock("./actions", () => ({
  connectSleeperLeagues: vi.fn(),
  fetchLeagueFreeAgents: vi.fn(),
  runAllLeagueBids: vi.fn(),
  runLeagueBid: vi.fn(),
  syncConnectedLeague: vi.fn(),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(),
  clearSleeperHandle: vi.fn(),
}));
vi.mock("@/app/actions/current-league", () => ({ rememberCurrentLeague: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "faab" }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

// react-dom reads `options` to apply a select's value; the fake DOM has none.
Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.querySelectorAll("option");
  },
});

const GUEST: HandleGateState = { kind: "guest" };
const MEMBER: HandleGateState = { kind: "member-unsaved" };

function panel(gate: HandleGateState) {
  return createElement(LeaguePanel, {
    formatName: "Redraft PPR",
    needLevel: "medium" as never,
    fallbackBudget: 100,
    leagueModeNotice: "",
    seasons: ["2026", "2025"],
    gate,
    urlViewer: null,
    formatSlug: "redraft-ppr",
    sourceSlug: null,
  });
}

function serialize(node: FakeNode, depth = 0): string {
  const pad = "  ".repeat(depth);
  if (node instanceof FakeText) return node.nodeType === 3 ? `${pad}"${node.data}"\n` : "";
  const el = node as FakeElement;
  const attrs = [...el.attributes.entries()].filter(([k]) => k !== "value" && k !== "checked");
  if (el instanceof FakeInput) {
    attrs.push(["(value)", el.value]);
    if (el.type === "checkbox") attrs.push(["(checked)", String(el.checked)]);
  }
  const shown = attrs
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => ` ${k}="${v.replace(/_r_[0-9a-z]+_/g, "_id_")}"`)
    .join("");
  const open = `${pad}<${el.localName}${shown}>\n`;
  return open + el.childNodes.map((c) => serialize(c, depth + 1)).join("");
}

const form = () => all().find((el) => el.localName === "form")!;
const input = (suffix: string) => all().find((el) => el.id.endsWith(suffix)) as FakeInput;

describe("FAAB username form", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // React 19 reads the form into FormData on submit; node cannot read a fake one.
    vi.stubGlobal("FormData", class {});
    // next/link reads self when a card with a link mounts.
    vi.stubGlobal("self", globalThis);
    vi.mocked(connectSleeperLeagues).mockReset();
    vi.mocked(saveSleeperHandle).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("server markup for a guest", () => {
    const html = renderToStaticMarkup(panel(GUEST));
    expect(html.slice(html.indexOf("<form"), html.indexOf("</form>") + 7)).toMatchInlineSnapshot(`"<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"><div><label for="_R_0_-username" class="ss-field-label">Sleeper username</label><input id="_R_0_-username" type="text" autoComplete="username" autoCapitalize="none" spellCheck="false" class="ss-field" value=""/></div><div><label for="_R_0_-season" class="ss-field-label">Season</label><select id="_R_0_-season" class="ss-field sm:w-28"><option value="2026" selected="">2026</option><option value="2025">2025</option></select></div><button type="submit" disabled="" class="ss-btn ss-btn-violet">Find my leagues</button></form>"`);
  });

  it("server markup for a signed-in reader with nothing saved", () => {
    const html = renderToStaticMarkup(panel(MEMBER));
    expect(html.slice(html.indexOf("<form"), html.indexOf("</form>") + 7)).toMatchInlineSnapshot(`"<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"><div><label for="_R_0_-username" class="ss-field-label">Sleeper username</label><input id="_R_0_-username" type="text" autoComplete="username" autoCapitalize="none" spellCheck="false" class="ss-field" value=""/></div><div><label for="_R_0_-season" class="ss-field-label">Season</label><select id="_R_0_-season" class="ss-field sm:w-28"><option value="2026" selected="">2026</option><option value="2025">2025</option></select></div><button type="submit" disabled="" class="ss-btn ss-btn-violet">Find my leagues</button><div class="flex min-h-11 items-center gap-2 sm:col-span-3"><input id="_R_0_-save-handle" type="checkbox" class="h-5 w-5 accent-violet" checked=""/><label for="_R_0_-save-handle" class="flex min-h-11 cursor-pointer items-center text-base text-ink-muted">Save this as my Sleeper username</label></div></form>"`);
  });

  it("guest: typed, pending, then error", async () => {
    let finish!: (value: never) => void;
    vi.mocked(connectSleeperLeagues).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await mount(panel(GUEST));
    await fire(form(), "submit");
    expect(connectSleeperLeagues).not.toHaveBeenCalled();
    await type(input("-username"), "  sleeperfan ");
    expect(serialize(form())).toMatchInlineSnapshot(`
      "<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label class="ss-field-label" for="_id_-username">
            "Sleeper username"
          <input (value)="  sleeperfan " autocapitalize="none" autocomplete="username" class="ss-field" id="_id_-username" spellcheck="false" type="text">
        <div>
          <label class="ss-field-label" for="_id_-season">
            "Season"
          <select class="ss-field sm:w-28" id="_id_-season">
            <option>
              "2026"
            <option>
              "2025"
        <button class="ss-btn ss-btn-violet" type="submit">
          "Find my leagues"
      "
    `);

    const event = await fire(form(), "submit");
    await tick();
    expect(event.defaultPrevented).toBe(true);
    expect(connectSleeperLeagues).toHaveBeenCalledWith({ username: "sleeperfan", season: "2026" });
    expect(saveSleeperHandle).not.toHaveBeenCalled();
    expect(serialize(form())).toMatchInlineSnapshot(`
      "<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label class="ss-field-label" for="_id_-username">
            "Sleeper username"
          <input (value)="  sleeperfan " autocapitalize="none" autocomplete="username" class="ss-field" id="_id_-username" spellcheck="false" type="text">
        <div>
          <label class="ss-field-label" for="_id_-season">
            "Season"
          <select class="ss-field sm:w-28" id="_id_-season">
            <option>
              "2026"
            <option>
              "2025"
        <button class="ss-btn ss-btn-violet" disabled="" type="submit">
          <svg aria-hidden="true" class="lucide lucide-loader-circle h-4 w-4 animate-spin motion-reduce:animate-none" fill="none" height="24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewbox="0 0 24 24" width="24" xmlns="http://www.w3.org/2000/svg">
            <path d="M21 12a9 9 0 1 1-6.219-8.56">
          "Finding"
      "
    `);

    finish({ ok: false, error: "No Sleeper user has that name." } as never);
    await tick();
    expect(serialize(form())).toMatchInlineSnapshot(`
      "<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label class="ss-field-label" for="_id_-username">
            "Sleeper username"
          <input (value)="  sleeperfan " aria-describedby="_id_-connect-error" aria-invalid="true" autocapitalize="none" autocomplete="username" class="ss-field" id="_id_-username" spellcheck="false" type="text">
        <div>
          <label class="ss-field-label" for="_id_-season">
            "Season"
          <select class="ss-field sm:w-28" id="_id_-season">
            <option>
              "2026"
            <option>
              "2025"
        <button class="ss-btn ss-btn-violet" type="submit">
          "Find my leagues"
        <p class="text-sm text-signal-danger sm:col-span-3" id="_id_-connect-error" role="alert">
          "No Sleeper user has that name."
      "
    `);
  });

  it("member: saves the handle first, and a save error shows in the form", async () => {
    vi.mocked(saveSleeperHandle).mockResolvedValue({ ok: false, error: "Save failed." } as never);
    await mount(panel(MEMBER));
    await type(input("-username"), "sleeperfan");
    await fire(form(), "submit");
    await tick();
    expect(saveSleeperHandle).toHaveBeenCalledWith({ username: "sleeperfan" });
    expect(connectSleeperLeagues).not.toHaveBeenCalled();
    expect(serialize(form())).toMatchInlineSnapshot(`
      "<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label class="ss-field-label" for="_id_-username">
            "Sleeper username"
          <input (value)="sleeperfan" aria-describedby="_id_-connect-error" aria-invalid="true" autocapitalize="none" autocomplete="username" class="ss-field" id="_id_-username" spellcheck="false" type="text">
        <div>
          <label class="ss-field-label" for="_id_-season">
            "Season"
          <select class="ss-field sm:w-28" id="_id_-season">
            <option>
              "2026"
            <option>
              "2025"
        <button class="ss-btn ss-btn-violet" type="submit">
          "Find my leagues"
        <div class="flex min-h-11 items-center gap-2 sm:col-span-3">
          <input (checked)="true" (value)="" class="h-5 w-5 accent-violet" id="_id_-save-handle" type="checkbox">
          <label class="flex min-h-11 cursor-pointer items-center text-base text-ink-muted" for="_id_-save-handle">
            "Save this as my Sleeper username"
        <p class="text-sm text-signal-danger sm:col-span-3" id="_id_-connect-error" role="alert">
          "Save failed."
      "
    `);
  });

  it("member: an unticked box looks up without saving", async () => {
    vi.mocked(connectSleeperLeagues).mockResolvedValue({ ok: false, error: "Nope." } as never);
    await mount(panel(MEMBER));
    const box = input("-save-handle");
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box, false);
    await fire(box, "click", { button: 0 });
    await type(input("-username"), "sleeperfan");
    await fire(form(), "submit");
    await tick();
    expect(saveSleeperHandle).not.toHaveBeenCalled();
    expect(connectSleeperLeagues).toHaveBeenCalledWith({ username: "sleeperfan", season: "2026" });
  });

  it("saved handle: the form inside the card", async () => {
    vi.mocked(connectSleeperLeagues).mockResolvedValue({ ok: false, error: "Nope." } as never);
    await mount(
      panel({
        kind: "member-saved",
        handle: { username: "sleeperfan", sleeperUserId: "1" } as never,
      }),
    );
    // A failed auto-run leaves the card to decide whether it is open.
    if (!form()) await click(byRole("button", "Change"));
    await tick();
    expect(serialize(form())).toMatchInlineSnapshot(`
      "<form class="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label class="ss-field-label" for="_id_-username">
            "Sleeper username"
          <input (value)="sleeperfan" autocapitalize="none" autocomplete="username" class="ss-field" id="_id_-username" spellcheck="false" type="text">
        <div>
          <label class="ss-field-label" for="_id_-season">
            "Season"
          <select class="ss-field sm:w-28" id="_id_-season">
            <option>
              "2026"
            <option>
              "2025"
        <button class="ss-btn ss-btn-violet" type="submit">
          "Find my leagues"
        <div class="flex min-h-11 items-center gap-2 sm:col-span-3">
          <input (checked)="false" (value)="" class="h-5 w-5 accent-violet" id="_id_-save-handle" type="checkbox">
          <label class="flex min-h-11 cursor-pointer items-center text-base text-ink-muted" for="_id_-save-handle">
            "Save this as my Sleeper username"
      "
    `);
  });
});
