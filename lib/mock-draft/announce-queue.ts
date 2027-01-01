/**
 * The queue behind the room announcer (design spec 13.1).
 *
 * Owns the order spoken lines go out in: one at a time, paced by the length of
 * the last one, into the newest outlet that is mounted. Polite lines wait until
 * urgent ones have been heard. A newer line takes out waiting lines it makes out
 * of date, and waiting pick lines are summed up when more than two build up. So
 * are waiting chat lines, and queued players other teams took are joined by name, so a burst stays short, and a line that ranks
 * above chat does not wait out the pause after one. No React and no DOM.
 */

import {
  pickLineText,
  type AnnounceChannel,
  type SpokenChatItem,
  type SpokenKind,
  type SpokenLine,
  type SpokenPick,
} from "./announce-lines";
import { lostLine } from "./draft-read";
import { supplyText } from "./supply-level";

/** A new live region is often silent if it gets text at once. */
export const OUTLET_WARMUP_MS = 150;
/** A line whose outlet goes away this soon after it was written was not heard. */
export const UNHEARD_MS = 1000;
const PAUSE_MS = 700;
const PAUSE_PER_CHARACTER_MS = 60;
const MAX_WAITING_PICKS = 2;
const MAX_WAITING_CHAT = 2;
const UNKNOWN_CHAT: readonly SpokenChatItem[] = [{ messageId: "", senderKey: null }];
/** Chat goes after picks, but in a fast draft one line is let through after this. */
const CHAT_PATIENCE_MS = 20_000;

/** Lower goes first. Lines of the same rank keep their order. */
const RANK: Record<SpokenKind, number> = {
  turn: 0,
  clock: 0,
  next: 0,
  notice: 0,
  clear: 0,
  lost: 0,
  pick: 1,
  news: 1,
  chat: 2,
};

/** A turn message says the last pick itself and replaces an older turn. */
const CLEARED_BY_KIND: Partial<Record<SpokenKind, readonly SpokenKind[]>> = {
  turn: ["turn", "clock", "next", "pick"],
  clock: ["clock"],
};

export type OutletWrite = (channel: AnnounceChannel, text: string) => void;

interface Outlet {
  write: OutletWrite;
  readyAt: number;
}

interface Waiting {
  line: SpokenLine;
  since: number;
}

interface Spoken {
  line: SpokenLine;
  outlet: Outlet;
  at: number;
}

export interface AnnouncerQueue {
  /** Adds an outlet on top of the stack. Returns the way to take it off. */
  addOutlet(write: OutletWrite): () => void;
  say(lines: readonly SpokenLine[]): void;
  /** Says a line the reader asked for, ahead of everything waiting. */
  sayNow(line: SpokenLine): void;
  /** Takes out waiting lines of these kinds. */
  drop(kinds: readonly SpokenKind[]): void;
  /** Takes removed or muted messages out of waiting chat lines and the summary. */
  dropChat(test: (item: SpokenChatItem) => boolean): void;
  /** Stops the timers. A later say or addOutlet starts them again. */
  stop(): void;
}

/** One summary in place of the newest pick line, when more than two wait. */
function sumPickLines(waiting: Waiting[]): Waiting[] {
  const picks = waiting.filter(({ line }) => line.pick);
  const count = picks.reduce((sum, { line }) => sum + line.pick!.count, 0);
  if (picks.length < 2 || count <= MAX_WAITING_PICKS) return waiting;
  const latest = picks[picks.length - 1];
  const pick: SpokenPick = { ...latest.line.pick!, count };
  const summary = { ...latest, line: { ...latest.line, pick, text: pickLineText(pick) } };
  return waiting.filter((w) => w === latest || !w.line.pick).map((w) => (w === latest ? summary : w));
}

/** One line with every name in place of the waiting lines about lost players, from `least` up. */
function joinLost(waiting: Waiting[], least: number): Waiting[] {
  const lost = waiting.filter(({ line }) => line.lost);
  if (lost.length < least) return waiting;
  const names = lost.flatMap(({ line }) => line.lost!);
  const latest = lost[lost.length - 1];
  const text = `${lostLine(names)}${least > 1 && latest.line.text.endsWith(NEXT_UP) ? NEXT_UP : ""}`;
  const joined = { ...latest, line: { ...latest.line, lost: names, text } };
  return waiting.filter((w) => w === latest || !w.line.lost).map((w) => (w === latest ? joined : w));
}
const NEXT_UP = " You pick next.";

const chatSummaryText = (count: number) => `${count} new chat ${count === 1 ? "message" : "messages"}.`;

/** One summary in place of the waiting chat lines, when more than two wait. */
function sumChatLines(waiting: Waiting[]): Waiting[] {
  const chats = waiting.filter(({ line }) => line.kind === "chat");
  const items = chats.flatMap(({ line }) => line.chat?.items ?? UNKNOWN_CHAT);
  if (chats.length < 2 || items.length <= MAX_WAITING_CHAT) return waiting;
  const latest = chats[chats.length - 1];
  const summary: Waiting = {
    // The oldest wait, so a run of picks still lets it through.
    since: Math.min(...chats.map((w) => w.since)),
    line: { channel: "polite", kind: "chat", text: chatSummaryText(items.length), chat: { items } },
  };
  return waiting
    .filter((w) => w === latest || w.line.kind !== "chat")
    .map((w) => (w === latest ? summary : w));
}

export function createAnnouncerQueue(): AnnouncerQueue {
  const outlets: Outlet[] = [];
  const waiting: Record<AnnounceChannel, Waiting[]> = { polite: [], assertive: [] };
  const timers: Record<AnnounceChannel, ReturnType<typeof setTimeout> | null> = {
    polite: null,
    assertive: null,
  };
  const spoken: Record<AnnounceChannel, Spoken | null> = { polite: null, assertive: null };
  const said = new Set<string>();

  function later(channel: AnnounceChannel, ms: number) {
    timers[channel] = setTimeout(() => {
      timers[channel] = null;
      pumpBoth();
    }, ms);
  }

  function take(channel: AnnounceChannel): SpokenLine {
    const list = waiting[channel];
    const patient = list.findIndex(
      ({ line, since }) => line.kind === "chat" && Date.now() - since > CHAT_PATIENCE_MS,
    );
    const letChatIn = patient > 0 && RANK[list[0].line.kind] === RANK.pick && spoken[channel]?.line.kind !== "chat";
    return list.splice(letChatIn ? patient : 0, 1)[0].line;
  }

  function pump(channel: AnnounceChannel, asked = false) {
    if (timers[channel] !== null || waiting[channel].length === 0) return;
    // Urgent speech often cuts off or wipes a polite line, so that one waits.
    const urgent = timers.assertive !== null || waiting.assertive.length > 0;
    if (channel === "polite" && urgent && !asked) return;
    // Chosen now, when the line is spoken, not when it was queued.
    const outlet = outlets[outlets.length - 1];
    if (!outlet) return;
    const wait = outlet.readyAt - Date.now();
    if (wait > 0) {
      later(channel, wait);
      return;
    }
    const line = take(channel);
    outlet.write(channel, line.text);
    spoken[channel] = { line, outlet, at: Date.now() };
    later(channel, PAUSE_MS + PAUSE_PER_CHARACTER_MS * line.text.length);
  }

  function hold(channel: AnnounceChannel) {
    if (timers[channel] !== null) clearTimeout(timers[channel]);
    timers[channel] = null;
  }

  function pumpBoth() {
    pump("assertive");
    pump("polite");
  }

  function drop(kinds: readonly SpokenKind[]) {
    for (const channel of ["polite", "assertive"] as const) {
      waiting[channel] = waiting[channel].filter(({ line }) => !kinds.includes(line.kind));
      const last = spoken[channel];
      // Out of date, so it is not said again if its outlet goes away.
      if (last && kinds.includes(last.line.kind)) spoken[channel] = null;
    }
  }

  function add(line: SpokenLine) {
    const list = waiting[line.channel];
    const at = list.findIndex((w) => RANK[w.line.kind] > RANK[line.kind]);
    list.splice(at < 0 ? list.length : at, 0, { line, since: Date.now() });
  }

  /** Puts back a line that went out with its dialog before it could be heard. */
  function sayAgain(channel: AnnounceChannel, outlet: Outlet) {
    const last = spoken[channel];
    if (last?.outlet !== outlet) return;
    spoken[channel] = null;
    if (Date.now() - last.at > UNHEARD_MS) return;
    waiting[channel].unshift({ line: last.line, since: last.at });
    hold(channel);
    // Focus goes back to the opener as a dialog closes, and that is read first.
    later(channel, OUTLET_WARMUP_MS);
  }

  return {
    addOutlet(write) {
      const outlet = { write, readyAt: Date.now() + OUTLET_WARMUP_MS };
      outlets.push(outlet);
      pumpBoth();
      return () => {
        const at = outlets.indexOf(outlet);
        if (at < 0) return;
        outlets.splice(at, 1);
        sayAgain("assertive", outlet);
        sayAgain("polite", outlet);
      };
    },
    say(lines) {
      for (const given of lines) {
        let line = given;
        if (line.supply) {
          const fresh = line.supply.filter((part) => !said.has(part.once));
          if (fresh.length === 0) continue;
          for (const part of fresh) said.add(part.once);
          line = { ...line, supply: fresh, text: supplyText(fresh) };
        }
        if (line.once) {
          if (said.has(line.once)) continue;
          said.add(line.once);
        }
        drop([...(CLEARED_BY_KIND[line.kind] ?? []), ...(line.clears ?? [])]);
        if (line.kind === "clear") continue;
        add(line);
        if (line.kind === "pick") waiting.polite = sumPickLines(waiting.polite);
        // On the clock, each old pick line would take seconds of the reader's own time.
        if (line.kind === "turn") waiting.polite = joinLost(waiting.polite, 1);
        if (line.kind === "lost") waiting.polite = joinLost(waiting.polite, 2);
        if (line.kind === "chat") waiting.polite = sumChatLines(waiting.polite);
        // A polite region queues speech, so writing now cuts nothing off.
        else if (line.channel === "polite" && spoken.polite?.line.kind === "chat") hold("polite");
      }
      pumpBoth();
    },
    sayNow(line) {
      hold(line.channel);
      waiting[line.channel].unshift({ line, since: Date.now() });
      pump(line.channel, true);
    },
    drop,
    dropChat(test) {
      for (const channel of ["polite", "assertive"] as const) {
        waiting[channel] = waiting[channel].flatMap((w) => {
          const items = w.line.chat?.items;
          if (!items) return [w];
          const kept = items.filter((item) => !test(item));
          if (kept.length === items.length) return [w];
          if (kept.length === 0) return [];
          const line = { ...w.line, text: chatSummaryText(kept.length), chat: { items: kept } };
          return [{ ...w, line }];
        });
        if (spoken[channel]?.line.chat?.items.some(test)) spoken[channel] = null;
      }
    },
    stop() {
      hold("polite");
      hold("assertive");
    },
  };
}
