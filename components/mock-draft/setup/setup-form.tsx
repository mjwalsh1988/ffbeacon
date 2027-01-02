"use client";

import type { Route } from "next";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { pickTimerWords } from "@/lib/mock-draft/clock-words";
import { cpuPlanLabel, RANDOM_CPU_PLAN, RANDOM_MODE_NOTE } from "@/lib/mock-draft/cpu-modes";
import { getKind } from "@/lib/mock-draft/kinds";
import { fillCpuPlans, lostCpuPlans, type LostCpuPlans, type RunAgainSettings } from "@/lib/mock-draft/run-again";
import { plainFormatName, sharesShortName, shortFormatName } from "@/lib/mock-draft/format-words";
import {
  leagueSetupLine,
  lineupChangeLine,
  lineupForFormat,
  type LeagueSetupField,
  type LeagueSetupNote,
} from "@/lib/mock-draft/league-setup";
import type { OpenRoomLink } from "@/lib/mock-draft/server/results";
import { defaultRoomName, validateRoomSettings, type RoomSettingsError } from "@/lib/mock-draft/settings";
import {
  CPU_SPEED_OPTIONS,
  LINEUP_SLOT_KEYS,
  MAX_ROUNDS,
  MIN_ROUNDS,
  PICK_TIMER_OPTIONS,
  ROOKIE_ROUND_OPTIONS,
  ROOM_NAME_MAX_LENGTH,
  ROUND_OPTIONS,
  TEAM_COUNT_OPTIONS,
  type AdpDates,
  type CpuPlan,
  type CpuWeights,
  type DraftKindSlug,
  type FormatChoice,
  type LineupSlots,
  type OrderingSelection,
  type RoomSettings,
} from "@/lib/mock-draft/types";
import { BoardPicker, type BoardPickerRow, type StaffBoardPickerRow } from "../draft/board-picker";
import { OrderControl } from "../draft/order-control";
import { PlusOrderOffer, type BoardOfferState } from "../draft/plus-order-offer";
import { wantArrivalFocus } from "../arrival-focus";
import { useRoomAnnouncer } from "../room-announcer";
import { ChoiceTiles, type ChoiceTile } from "./choice-tiles";
import { DisclosureMark } from "./disclosure-mark";
import { LeagueSettingsPanel, type LeagueFact } from "./league-settings-panel";
import { LineupSpots } from "./lineup-spots";
import { LineupStepper } from "./lineup-stepper";
import { RoomSummary } from "./room-summary";
import { ALL_STEPS, SETUP_STEPS, StepRail } from "./step-rail";

/**
 * The setup walkthrough (design spec section 3). It reads and writes nothing:
 * the page passes the choices in and creates the room from onCreate, and the
 * form then goes to the room itself. With mode "edit" it is the lobby's
 * "Change settings" dialog: onSave takes what changed and the page stays. It
 * needs a RoomAnnouncerProvider above it.
 */

/**
 * What onCreate answers. It returns this and does not redirect. A room that was
 * made is ok, even when saving the list order then failed.
 */
export type SetupCreateResult =
  | { ok: true; code: string; orderingFailed?: boolean }
  | {
      ok: false;
      /** Plain words, safe to show. */
      message: string;
      errors?: RoomSettingsError[];
      openRooms?: OpenRoomLink[];
    };

/** The settings the member chose. roomName is left out until they type one. */
export type SetupRoomSettings = Omit<RoomSettings, "roomName"> & {
  roomName?: string;
  /** The computer modes of the draft being run again, first team first. */
  cpuPlans?: CpuPlan[];
};

/**
 * A board row for setup. mismatch is the scope note only (describeBoardMismatch
 * with no board format); the form adds the format note for the chosen format.
 */
export type SetupBoardRow = BoardPickerRow & { formatSlug: string | null };
export type SetupStaffBoardRow = StaffBoardPickerRow & { formatSlug: string | null };

/** From a league, or from a finished draft when leagueName is left out. */
export type SetupPrefill = RunAgainSettings & {
  leagueName?: string;
  /** The Sleeper id, for the way back to the league. */
  leagueId?: string;
  /** Made from the league's name, and sent with the room like a typed one. */
  roomName?: string;
  /** What could not match the league, and what to know about it. */
  notes?: readonly LeagueSetupNote[];
};

export interface SetupFormProps {
  mode?: "create";
  kindSlug: DraftKindSlug;
  /** The kind's computer weights with any admin changes applied. */
  cpuProfile: CpuWeights;
  formats: readonly FormatChoice[];
  /** "" when the name has a blocked word, as the server treats it. */
  memberName: string;
  /** The reader's saved format, used when there is no league. */
  savedFormatSlug?: string | null;
  prefill?: SetupPrefill | null;
  rookieClassYear: number;
  /** The default value source's display name. */
  sourceName: string;
  /**
   * The date each format's ADP last changed. Left out while it is on the way,
   * and null when none could be read.
   */
  adpDates?: AdpDates | null;
  /** Decided on the server: what this reader may do with ranking boards. */
  boardOffer: BoardOfferState;
  /** Null while they are not read. */
  myBoards: readonly SetupBoardRow[] | null;
  staffBoards: readonly SetupStaffBoardRow[] | null;
  boardsProblem?: string | null;
  /** The id of the page's h1. */
  labelledBy?: string;
  onCreate: (settings: SetupRoomSettings, ordering: OrderingSelection) => Promise<SetupCreateResult>;
}

/** What onSave answers. A RoomRefusal fits. */
export type SetupSaveResult =
  | { ok: true }
  | { ok: false; code?: string; message: string; errors?: RoomSettingsError[] };

export type SetupChanges = Partial<Omit<RoomSettings, "draftKind">>;

/** The settings of a room that has not started. */
export type SetupEditProps = Pick<
  SetupFormProps,
  "kindSlug" | "cpuProfile" | "formats" | "memberName" | "rookieClassYear" | "labelledBy"
> & {
  mode: "edit";
  current: RoomSettings;
  /** Teams a person has. The room cannot have fewer teams than this. */
  peopleCount: number;
  onSave: (changes: SetupChanges) => Promise<SetupSaveResult>;
  /** The lobby closes the dialog. */
  onSaved: () => void;
};

/** A league says the format and the size, so only these steps are left. */
const LEAGUE_STEPS: readonly number[] = [3, 4, 5];

/** Stands in while there is no format, so the form still draws. */
const NO_FORMAT: FormatChoice = {
  slug: "",
  displayName: "No format",
  scoringType: "",
  isSuperflex: false,
  isTePremium: false,
  tePremiumBonus: 0,
};

const NOT_CREATED = "The room was not created. Your choices are still here. Try again.";
const UNKNOWN_OUTCOME = "We could not tell if the room was created. Check your rooms before you try again.";
const NOT_SAVED = "The settings did not change. Try again.";
const UNKNOWN_SAVE = "We could not tell if the settings were saved. Check the room settings and try again.";
const NOTHING_CHANGED = "Nothing has changed.";

type Field = keyof RoomSettings;

/** Which step each setting is on, and the element id suffix that takes focus. */
const FIELDS: Partial<Record<Field, { step: number; target: string }>> = {
  formatSlug: { step: 1, target: "format" },
  teams: { step: 2, target: "teams" },
  rounds: { step: 2, target: "rounds" },
  lineup: { step: 2, target: "lineup" },
  pickTimerSeconds: { step: 3, target: "timer" },
  cpuAutopick: { step: 3, target: "autopick" },
  cpuPickSpeedSeconds: { step: 3, target: "speed" },
  draftOrder: { step: 4, target: "order" },
  rookiePicks: { step: 4, target: "rookies" },
  rookieRounds: { step: 4, target: "rookierounds" },
  seatOrder: { step: 4, target: "seats" },
  roomName: { step: 5, target: "name" },
  watch: { step: 5, target: "watch" },
  chat: { step: 5, target: "chat" },
};

const STEP_TITLES = ["Pick a format", "Size the league", "Set the clock", "Add extras", "Invite people"];

const SLOT_SHORT: Partial<Record<(typeof LINEUP_SLOT_KEYS)[number], string>> = { SUPER_FLEX: "SUPERFLEX" };

export function lineupText(lineup: LineupSlots): string {
  const spots = LINEUP_SLOT_KEYS.filter((key) => lineup[key] > 0).map(
    (key) => `${lineup[key]} ${SLOT_SHORT[key] ?? key}`,
  );
  return spots.length > 0 ? spots.join(", ") : "No starting spots";
}

/** The words for each setting "Run it again" can carry, in the order of the steps. */
const CARRIED_WORDS = [
  ["formatSlug", "format"],
  ["teams", "teams"],
  ["rounds", "rounds"],
  ["lineup", "starting lineup"],
  ["pickTimerSeconds", "clock"],
  ["cpuAutopick", "computer picking"],
  ["cpuPickSpeedSeconds", "computer speed"],
  ["draftOrder", "draft order"],
  ["rookiePicks", "rookie picks"],
  ["rookieRounds", "rookie rounds"],
  ["seatOrder", "team order"],
  ["watch", "watching"],
  ["chat", "chat"],
] as const;

const wordList = (words: readonly string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : (words[0] ?? "");

/** One sentence for each reason a mode from the last draft is not used here. */
const lostModes = ({ notOffered, noTeam }: LostCpuPlans): string[] => [
  ...(notOffered > 0
    ? [`${notOffered === 1 ? "One mode" : `${notOffered} modes`} from that draft cannot be used here, so random is used.`]
    : []),
  ...(noTeam > 0
    ? [`This room has fewer teams, so ${noTeam === 1 ? "one mode" : `${noTeam} modes`} from that draft ${noTeam === 1 ? "is" : "are"} left out.`]
    : []),
];

/** What "Run it again" filled in, and what it could not. `modes` is what this room can use of the old modes. */
function runAgainNote(prefill: SetupPrefill, modes: { kept: number; lost: LostCpuPlans }): string {
  if (prefill.unread) {
    return "The settings from that draft did not load. Check each step before you create the room.";
  }
  // A setting with no control on screen is not named.
  const hidden: Partial<Record<(typeof CARRIED_WORDS)[number][0], boolean>> = {
    cpuPickSpeedSeconds: prefill.cpuAutopick === false,
    rookieRounds: prefill.rookiePicks !== true,
  };
  const carried = CARRIED_WORDS.filter(([field]) => prefill[field] !== undefined && !hidden[field]);
  const refused = CARRIED_WORDS.filter(([field]) => field !== "formatSlug" && prefill.notAllowed?.includes(field));
  const sentences: string[] = [];
  const words: string[] = carried.map(([, word]) => word);
  const picks = prefill.cpuAutopick !== false;
  if (picks && modes.kept > 0) words.push("computer team modes");
  if (words.length > 0) sentences.push(`Filled in from your last draft: ${wordList(words)}.`);
  if (refused.length > 0) {
    sentences.push(`No longer allowed, so back to the usual setting: ${wordList(refused.map(([, word]) => word))}.`);
  }
  if (prefill.formatMissing) sentences.push("That draft's format is no longer offered, so check the format.");
  if (picks) sentences.push(...lostModes(modes.lost));
  return sentences.join(" ");
}

/** The computer modes kept from the last draft, by place in the order, or how teams get one. */
function modeNote(plans: readonly CpuPlan[], lost: LostCpuPlans): string {
  const kept = plans.flatMap((plan, i) => (plan === RANDOM_CPU_PLAN ? [] : [`team ${i + 1} ${cpuPlanLabel(plan)}`]));
  const gone = lostModes(lost).map((sentence) => ` ${sentence}`).join("");
  if (kept.length === 0) return `${RANDOM_MODE_NOTE}${gone}`;
  return `Computer modes from your last draft: ${wordList(kept)}.${gone} Any other computer team gets a random mode when the draft starts. You can change them in the lobby.`;
}

/** The short names of design spec 3.3. Two formats that would share one keep their own. */
export function formatTiles(formats: readonly FormatChoice[]): ChoiceTile[] {
  return formats.map((format) => {
    if (sharesShortName(format, formats)) return { value: format.slug, title: format.displayName };
    const qb = format.isSuperflex ? "Two quarterbacks can start" : "One quarterback starts";
    return {
      value: format.slug,
      title: shortFormatName(format),
      help: format.isTePremium ? `${qb}, tight ends score more` : qb,
    };
  });
}

const sameLineup = (a: LineupSlots, b: LineupSlots) => LINEUP_SLOT_KEYS.every((key) => a[key] === b[key]);

/** The settings in `next` that differ from the room's. */
function changesFrom(current: RoomSettings, next: RoomSettings): SetupChanges {
  const changed = (Object.keys(next) as (keyof RoomSettings)[]).filter((key) =>
    key === "lineup" ? !sameLineup(next.lineup, current.lineup) : next[key] !== current[key],
  );
  return Object.fromEntries(changed.map((key) => [key, next[key]]));
}

const numberTiles = (values: readonly number[]) =>
  values.map((value) => ({ value: String(value), title: String(value) }));

export function SetupForm(props: SetupFormProps | SetupEditProps) {
  const { formats, memberName } = props;
  const edit = props.mode === "edit" ? props : null;
  const make = props.mode === "edit" ? null : props;
  const prefill = make?.prefill;
  const current = edit?.current;
  const leagueName = prefill?.leagueName;
  const fromLeague = leagueName !== undefined;
  const steps = fromLeague ? LEAGUE_STEPS : ALL_STEPS;
  const router = useRouter();
  const kind = getKind(props.kindSlug)!;
  const d = kind.defaults;
  const announcer = useRoomAnnouncer();
  const id = useId();

  const offered = (slug: string | null | undefined) => formats.find((f) => f.slug === slug)?.slug;
  const [formatSlug, setFormatSlug] = useState(
    () =>
      current?.formatSlug ??
      offered(prefill?.formatSlug) ??
      offered(make?.savedFormatSlug) ??
      offered(d.formatSlug) ??
      formats[0]?.slug ??
      "",
  );
  const [values, setValues] = useState(() => {
    // Editing starts from the room, creating from the kind's defaults.
    const from = current ?? d;
    return {
      roomName: current?.roomName ?? prefill?.roomName ?? defaultRoomName(memberName),
      // A league size the form does not offer would show one number and send another.
      teams: current?.teams ?? TEAM_COUNT_OPTIONS.find((teams) => teams === prefill?.teams) ?? d.teams,
      rounds: current?.rounds ?? ROUND_OPTIONS.find((rounds) => rounds === prefill?.rounds) ?? d.rounds,
      draftOrder: prefill?.draftOrder ?? from.draftOrder,
      seatOrder: prefill?.seatOrder ?? from.seatOrder,
      // Null is "No timer", a choice of its own.
      pickTimerSeconds:
        prefill?.pickTimerSeconds !== undefined ? prefill.pickTimerSeconds : from.pickTimerSeconds,
      cpuAutopick: prefill?.cpuAutopick ?? from.cpuAutopick,
      cpuPickSpeedSeconds: prefill?.cpuPickSpeedSeconds ?? from.cpuPickSpeedSeconds,
      rookiePicks: prefill?.rookiePicks ?? from.rookiePicks,
      rookieRounds: prefill?.rookieRounds ?? from.rookieRounds,
      watch: prefill?.watch ?? from.watch,
      chat: prefill?.chat ?? from.chat,
    };
  });
  const [nameEdited, setNameEdited] = useState(edit !== null || prefill?.roomName !== undefined);
  /** Set once the member changes a spot, so a new format leaves it alone. */
  const [edited, setEdited] = useState<LineupSlots | null>(() => {
    // A finished draft's spots are kept like the room's own. A league's follow its format.
    const from = current ?? (prefill?.leagueName === undefined ? prefill : null);
    if (!from?.lineup) return null;
    const format = formats.find((f) => f.slug === from.formatSlug);
    // The kind's own lineup still follows a change of format.
    return sameLineup(from.lineup, kind.defaultLineup(format ?? NO_FORMAT)) ? null : from.lineup;
  });
  const [ordering, setOrdering] = useState<OrderingSelection>({ id: "values", formatSlug: null });
  const [boardName, setBoardName] = useState<string | null>(null);
  const [step, setStep] = useState(steps[0]!);
  const [leagueOpen, setLeagueOpen] = useState(false);
  const [errors, setErrors] = useState<RoomSettingsError[]>([]);
  const [failure, setFailure] = useState<{ message: string; openRooms: OpenRoomLink[]; unknown?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lineupOpen, setLineupOpen] = useState(false);
  const [focusOn, setFocusOn] = useState<{ target: string; turn: number } | null>(null);
  const [reported, setReported] = useState(0);
  const sending = useRef(false);
  const turn = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const noteSaid = useRef(false);
  // Worked out once, from the room as it was filled in. The note in step 3 follows later changes.
  const [note] = useState(() => {
    if (!prefill) return "";
    if (prefill.leagueName !== undefined) return leagueSetupLine(prefill.leagueName, prefill.notes ?? []);
    const plans = prefill.cpuPlans ?? [];
    const room = { draftKind: kind.slug, formatSlug, teams: values.teams };
    const kept = fillCpuPlans(plans, room).filter((plan) => plan !== RANDOM_CPU_PLAN).length;
    return runAgainNote(prefill, { kept, lost: lostCpuPlans(plans, room) });
  });

  // Said once on arrival. Focus stays where the browser puts it, above the form.
  useEffect(() => {
    if (!note || noteSaid.current) return;
    noteSaid.current = true;
    announcer.polite(note);
  }, [note, announcer]);

  const format = formats.find((f) => f.slug === formatSlug);
  const lineupFor = (chosen: FormatChoice | undefined): LineupSlots => {
    if (edited) return edited;
    if (prefill?.lineup && prefill.formatSlug === chosen?.slug) return prefill.lineup;
    if (!fromLeague || !prefill?.lineup || !chosen) return kind.defaultLineup(chosen ?? NO_FORMAT);
    // A league's own spots stay. Only the quarterback spots follow the format.
    const same = chosen.isSuperflex === formats.find((f) => f.slug === prefill.formatSlug)?.isSuperflex;
    return same ? prefill.lineup : lineupForFormat(prefill.lineup, chosen.isSuperflex);
  };
  const lineup = lineupFor(format);
  /** What the league filled in, to mark what is changed after that. */
  const [filledIn] = useState({ formatSlug, teams: values.teams, rounds: values.rounds, lineup });
  const changed: Record<LeagueSetupField, boolean> = {
    formatSlug: formatSlug !== filledIn.formatSlug,
    teams: values.teams !== filledIn.teams,
    rounds: values.rounds !== filledIn.rounds,
    lineup: !sameLineup(lineup, filledIn.lineup),
  };
  /** A new format moved the quarterback spots, which the member did not ask for. */
  const lineupMoved = fromLeague && !edited ? lineupChangeLine(filledIn.lineup, lineup) : null;
  // The sentences about a league's spots hold until the member changes a spot.
  // What is said about tight ends holds in any format with the same bonus.
  const sameBonus = format?.tePremiumBonus === formats.find((f) => f.slug === prefill?.formatSlug)?.tePremiumBonus;
  const leagueNotes = (prefill?.notes ?? []).filter(({ field, kind }) => {
    if (field === "lineup") return !(edited && changed.lineup);
    if (field === "formatSlug" && kind === "about") return sameBonus;
    return !changed[field];
  });
  const totalPicks = values.teams * values.rounds;
  const planRoom = { draftKind: kind.slug, formatSlug, teams: values.teams };
  const cpuPlans = prefill?.cpuPlans && fillCpuPlans(prefill.cpuPlans, planRoom);
  const lostPlans = lostCpuPlans(prefill?.cpuPlans ?? [], planRoom);

  useEffect(() => {
    if (reported > 0) summaryRef.current?.focus();
  }, [reported]);

  useEffect(() => {
    if (!focusOn) return;
    const box = document.getElementById(`${id}-${focusOn.target}`);
    if (!box) return;
    const inside =
      box.querySelector<HTMLElement>("input:checked") ??
      box.querySelector<HTMLElement>("input") ??
      box.querySelector<HTMLElement>("button");
    (inside ?? box).focus();
  }, [focusOn, id]);

  const focus = (target: string) => setFocusOn({ target, turn: ++turn.current });

  const goTo = (next: number) => {
    setStep(next);
    focus(`step-${next}`);
  };

  const openField = (field: Field) => {
    const where = FIELDS[field];
    if (!where) return;
    if (steps.includes(where.step)) setStep(where.step);
    else setLeagueOpen(true);
    if (field === "lineup") setLineupOpen(true);
    focus(where.target);
  };

  const clear = (field: Field) => setErrors((all) => all.filter((error) => error.field !== field));

  const set = <K extends keyof typeof values>(field: K, value: (typeof values)[K]) => {
    setValues((all) => ({ ...all, [field]: value }));
    clear(field);
    // The lineup messages depend on the number of rounds.
    if (field === "rounds") clear("lineup");
  };

  const errorFor = (field: Field) =>
    errors
      .filter((error) => error.field === field)
      .map((error) => error.message)
      .join(" ") || null;

  const report = (found: RoomSettingsError[], refused: typeof failure) => {
    setErrors(found);
    setFailure(refused);
    // A refused setting is never left behind a closed button.
    if (found.some(({ field }) => field && !steps.includes(FIELDS[field]?.step ?? steps[0]!))) setLeagueOpen(true);
    setReported((count) => count + 1);
  };

  /** Sends what changed. The page stays, and the lobby closes the dialog. */
  const save = async ({ current, onSave, onSaved }: SetupEditProps, next: RoomSettings) => {
    const changes = changesFrom(current, next);
    if (Object.keys(changes).length === 0) {
      announcer.polite(NOTHING_CHANGED);
      return;
    }
    sending.current = true;
    setBusy(true);
    setErrors([]);
    setFailure(null);
    announcer.polite("Saving the settings.");
    let result: SetupSaveResult | null;
    try {
      result = await onSave(changes);
    } catch (error) {
      unstable_rethrow(error);
      result = null;
    }
    if (result?.ok) {
      announcer.polite("Room settings saved.");
      onSaved();
      return;
    }
    sending.current = false;
    setBusy(false);
    if (!result) return report([], { message: UNKNOWN_SAVE, openRooms: [] });
    if (result.code === "unchanged") return announcer.polite(NOTHING_CHANGED);
    if (result.errors?.length) return report(result.errors, null);
    report([], { message: result.message || NOT_SAVED, openRooms: [] });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    const checked = validateRoomSettings(
      { ...values, draftKind: kind.slug, formatSlug, lineup },
      { kind: { ...kind, cpuProfile: props.cpuProfile }, formats, memberName },
    );
    const found = checked.ok ? [] : [...checked.errors];
    if (edit && values.teams < edit.peopleCount) {
      const people = edit.peopleCount === 1 ? "1 person has" : `${edit.peopleCount} people have`;
      found.push({
        field: "teams",
        message: `${people} a team. Keep at least that many teams, or ask someone to leave their team first.`,
      });
    }
    if (!checked.ok || found.length > 0) return report(found, null);
    if (edit) return save(edit, checked.settings);
    sending.current = true;
    setBusy(true);
    setErrors([]);
    setFailure(null);
    announcer.polite("Creating the room.");
    const { roomName, ...rest } = checked.settings;
    let result: SetupCreateResult | null;
    try {
      result = await make!.onCreate(
        { ...rest, ...(nameEdited ? { roomName } : {}), ...(cpuPlans ? { cpuPlans } : {}) },
        ordering,
      );
    } catch (error) {
      // A redirect is the page leaving, not a failure. The button stays busy.
      unstable_rethrow(error);
      result = null;
    }
    if (result?.ok) {
      // The page leaves, so the button stays busy.
      const order = result.orderingFailed ? "?order=failed" : "";
      wantArrivalFocus();
      router.push(`/mock-draft/${result.code}${order}` as Route);
      return;
    }
    sending.current = false;
    setBusy(false);
    // No answer: the server may have made the room.
    if (!result) return report([], { message: UNKNOWN_OUTCOME, openRooms: [], unknown: true });
    if (result.errors?.length) return report(result.errors, null);
    report([], { message: result.message || NOT_CREATED, openRooms: result.openRooms ?? [] });
  };

  const errorSteps = errors.flatMap((error) => {
    const where = error.field ? FIELDS[error.field] : undefined;
    return where ? [where.step] : [];
  });

  const pickSpeedHelp: Record<number, [string, string]> = {
    0: ["Instant", "No wait"],
    2: ["2 seconds", "Easy to follow"],
    5: ["5 seconds", "Slower"],
  };

  // In the dialog the headings sit under its h2.
  const Heading = edit ? "h3" : "h2";
  // The dialog is narrow at every screen width, so it shows one step at a time.
  const otherStep = edit ? "hidden" : "hidden lg:block";
  const wideOnly = edit ? "" : "lg:hidden";

  const section = (number: number, children: ReactNode) => (
    <section
      aria-labelledby={`${id}-step-${number}`}
      className={`space-y-5 border-b border-line-soft py-6 ${step === number ? "" : otherStep}`}
      onFocus={() => setStep(number)}
    >
      <Heading id={`${id}-step-${number}`} tabIndex={-1} className="ss-display flex flex-wrap items-baseline gap-3 text-[28px] text-ink">
        <span className="ss-kicker">{`Step ${steps.indexOf(number) + 1}`}</span> {STEP_TITLES[number - 1]}
      </Heading>
      {children}
    </section>
  );

  // With the league panel there, the whole page uses its plain names for a format.
  const namedFormats = fromLeague
    ? formats.map((f) => ({ ...f, displayName: plainFormatName(f, formats) }))
    : formats;
  const formatWords = format ? plainFormatName(format, formats) : NO_FORMAT.displayName;
  const fact = (field: LeagueSetupField, label: string, value: string): LeagueFact => ({
    label,
    value,
    changed: changed[field],
  });

  const roundsError = errorFor("rounds");
  const lineupError = errorFor("lineup");
  const nameError = errorFor("roomName");

  // Step 1 and step 2, or the league panel when a league filled them in.
  const formatFields = (
    <ChoiceTiles
      id={`${id}-format`}
      legend="Format"
      options={formatTiles(formats)}
      value={formatSlug}
      error={errorFor("formatSlug")}
      onChange={(slug) => {
        setFormatSlug(slug);
        clear("formatSlug");
        clear("lineup");
        if (!fromLeague) return;
        const next = lineupFor(formats.find((f) => f.slug === slug));
        const line = lineupChangeLine(lineup, next);
        if (line) {
          announcer.polite(
            sameLineup(next, filledIn.lineup) ? "The starting lineup is the one from your league again." : line,
          );
        }
      }}
    />
  );

  const sizeFields = (
    <>
      <ChoiceTiles
        id={`${id}-teams`}
        legend="Teams"
        options={numberTiles(TEAM_COUNT_OPTIONS)}
        value={String(values.teams)}
        error={errorFor("teams")}
        onChange={(value) => set("teams", Number(value) as RoomSettings["teams"])}
      />
      {edit && edit.peopleCount > 0 && values.teams < edit.current.teams && (
        <p className="text-sm text-ink-muted">People in the teams you remove move to an open team.</p>
      )}
      <div id={`${id}-rounds`} className="space-y-3">
        <ChoiceTiles
          id={`${id}-roundtiles`}
          legend="Rounds"
          options={[
            { value: "15", title: "15", help: "Quick" },
            { value: "20", title: "20", help: "Standard" },
            { value: "25", title: "25", help: "Deep" },
            { value: "30", title: "30", help: "Full startup" },
          ]}
          value={String(values.rounds)}
          error={roundsError}
          onChange={(value) => set("rounds", Number(value))}
        />
        <div>
          <label className="ss-field-label" htmlFor={`${id}-roundlist`}>
            Or choose another length
          </label>
          <select
            id={`${id}-roundlist`}
            className="ss-field max-w-40"
            value={String(values.rounds)}
            aria-invalid={roundsError ? true : undefined}
            aria-describedby={roundsError ? `${id}-roundtiles-error` : undefined}
            onChange={(event) => set("rounds", Number(event.target.value))}
          >
            {Array.from({ length: MAX_ROUNDS - MIN_ROUNDS + 1 }, (_, i) => String(MIN_ROUNDS + i)).map(
              (rounds) => (
                <option key={rounds} value={rounds}>
                  {rounds}
                </option>
              ),
            )}
          </select>
        </div>
      </div>
      <details
        className="group"
        open={lineupOpen}
        onToggle={(event) => setLineupOpen(event.currentTarget.open)}
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-ink [&::-webkit-details-marker]:hidden">
          <DisclosureMark />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <span className="font-bold underline underline-offset-4">Starting lineup</span>{" "}
            <span className="text-sm text-ink-muted">{lineupText(lineup)}</span>
          </span>
        </summary>
        <div
          id={`${id}-lineup`}
          role="group"
          aria-label="Starting lineup"
          aria-describedby={lineupError ? `${id}-lineup-error` : undefined}
        >
          <div className="pb-3 pt-2">
            <LineupSpots lineup={lineup} />
          </div>
          <ul role="list" className="grid border-t border-line sm:grid-cols-2 sm:gap-x-8">
            {LINEUP_SLOT_KEYS.map((slot) => (
              <LineupStepper
                key={slot}
                slot={slot}
                count={lineup[slot]}
                onChange={(count) => {
                  setEdited({ ...lineup, [slot]: count });
                  clear("lineup");
                }}
              />
            ))}
          </ul>
        </div>
      </details>
      {lineupError && (
        <p id={`${id}-lineup-error`} className="text-sm text-flare-ink">
          {lineupError}
        </p>
      )}
    </>
  );

  return (
    <form
      noValidate
      aria-labelledby={props.labelledBy}
      aria-label={props.labelledBy ? undefined : edit ? "Change settings" : "Start a mock draft"}
      onSubmit={(event) => void submit(event)}
      onKeyDown={(event) => {
        // Enter on a choice must not create the room.
        const target = event.target as HTMLInputElement;
        if (event.key === "Enter" && target.type === "radio") event.preventDefault();
      }}
    >
      {(errors.length > 0 || failure) && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="group"
          aria-labelledby={`${id}-problem`}
          className="mb-6 space-y-2 border-l-4 border-flare-ink pl-4"
        >
          {errors.length > 0 ? (
            <>
              <Heading id={`${id}-problem`} className="ss-display text-2xl text-ink">
                {`Fix ${errors.length} ${errors.length === 1 ? "thing" : "things"} before you ${
                  edit ? "save" : "create the room"
                }`}
              </Heading>
              <ul role="list">
                {errors.map((error, index) => {
                  const where = error.field ? FIELDS[error.field] : undefined;
                  return (
                    <li key={`${error.field}-${index}`}>
                      {where ? (
                        <a
                          href={`#${id}-${where.target}`}
                          className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
                          onClick={(event) => {
                            event.preventDefault();
                            openField(error.field!);
                          }}
                        >
                          {error.message}
                        </a>
                      ) : (
                        <span className="text-ink">{error.message}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <p id={`${id}-problem`} className="font-bold text-ink">
                {failure!.message}
              </p>
              {failure!.unknown && (
                <Link
                  href={"/tools/mock-draft" as Route}
                  className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
                >
                  Check your rooms
                </Link>
              )}
              {failure!.openRooms.length > 0 && (
                <ul role="list">
                  {failure!.openRooms.map((room) => (
                    <li key={room.code}>
                      <Link
                        href={`/mock-draft/${room.code}` as Route}
                        className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
                      >
                        {room.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <div className={edit ? undefined : "grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"}>
        <div className="min-w-0">
          {fromLeague && (
            <LeagueSettingsPanel
              id={`${id}-league`}
              leagueName={leagueName}
              leagueId={prefill?.leagueId}
              format={fact("formatSlug", "Format", formatWords)}
              teams={fact("teams", "Teams", String(values.teams))}
              rounds={fact("rounds", "Rounds", String(values.rounds))}
              lineupFact={fact("lineup", "Starting lineup", lineupText(lineup))}
              lineup={lineup}
              lineupMoved={leagueOpen ? null : lineupMoved}
              notes={leagueNotes}
              open={leagueOpen}
              onToggle={() => {
                setLeagueOpen(!leagueOpen);
                // The heading inside says what opened. Closing leaves focus on the button.
                if (!leagueOpen) focus("league-heading");
              }}
              onDone={() => {
                setLeagueOpen(false);
                focus("league-toggle");
              }}
            >
              {formatFields}
              {lineupMoved && <p className="text-sm text-ink">{lineupMoved}</p>}
              {sizeFields}
            </LeagueSettingsPanel>
          )}
          <StepRail current={step} steps={steps} errorSteps={errorSteps} onGo={goTo} />

          {!fromLeague &&
            section(
              1,
              <>
                {prefill && <p className="text-sm text-ink-muted">{note}</p>}
                {formatFields}
              </>,
            )}

          {!fromLeague && section(2, sizeFields)}

          {section(
            3,
            <>
              <ChoiceTiles
                id={`${id}-timer`}
                legend="Time per pick"
                options={PICK_TIMER_OPTIONS.map((seconds) => ({
                  value: String(seconds),
                  title: pickTimerWords(seconds),
                  help: seconds === null ? "No rush" : undefined,
                }))}
                value={String(values.pickTimerSeconds)}
                error={errorFor("pickTimerSeconds")}
                onChange={(value) =>
                  set("pickTimerSeconds", PICK_TIMER_OPTIONS.find((s) => String(s) === value) ?? null)
                }
              />
              <ChoiceTiles
                id={`${id}-autopick`}
                legend="When time runs out"
                options={[
                  { value: "on", title: "Autopick", help: "The computer picks for anyone out of time, and for empty teams" },
                  { value: "off", title: "Wait", help: "Nobody is picked for. You pick for empty teams" },
                ]}
                value={values.cpuAutopick ? "on" : "off"}
                error={errorFor("cpuAutopick")}
                onChange={(value) => set("cpuAutopick", value === "on")}
              />
              {values.cpuAutopick && (
                <ChoiceTiles
                  id={`${id}-speed`}
                  legend="Computer speed"
                  options={CPU_SPEED_OPTIONS.map((seconds) => ({
                    value: String(seconds),
                    title: pickSpeedHelp[seconds]![0],
                    help: pickSpeedHelp[seconds]![1],
                  }))}
                  value={String(values.cpuPickSpeedSeconds)}
                  error={errorFor("cpuPickSpeedSeconds")}
                  onChange={(value) =>
                    set("cpuPickSpeedSeconds", Number(value) as RoomSettings["cpuPickSpeedSeconds"])
                  }
                />
              )}
              {!edit && values.cpuAutopick && (
                <p className="text-sm text-ink-muted">{modeNote(cpuPlans ?? [], lostPlans)}</p>
              )}
            </>,
          )}

          {section(
            4,
            <>
              <ChoiceTiles
                id={`${id}-order`}
                legend="Draft order"
                options={[
                  { value: "snake", title: "Snake", help: "The order turns around every round" },
                  {
                    value: "snake_3rr",
                    title: "3RR",
                    help: "Third round reversal. Round 3 runs the same way as round 2, which helps teams that picked late in round 1",
                  },
                ]}
                advanced={{
                  summary: "Advanced order",
                  options: [{ value: "linear", title: "Linear", help: "Every round runs in the same direction" }],
                }}
                value={values.draftOrder}
                error={errorFor("draftOrder")}
                onChange={(value) => set("draftOrder", value as RoomSettings["draftOrder"])}
              />
              {kind.supportsRookiePicks && (
                <ChoiceTiles
                  id={`${id}-rookies`}
                  legend="Next year's rookie picks"
                  options={[
                    { value: "off", title: "Leave out", help: "Players only" },
                    { value: "on", title: "Include", help: `Adds picks like ${props.rookieClassYear} 1.01 to the player list` },
                  ]}
                  value={values.rookiePicks ? "on" : "off"}
                  error={errorFor("rookiePicks")}
                  onChange={(value) => set("rookiePicks", value === "on")}
                />
              )}
              {values.rookiePicks && (
                <ChoiceTiles
                  id={`${id}-rookierounds`}
                  legend="Rounds of rookie picks"
                  options={numberTiles(ROOKIE_ROUND_OPTIONS)}
                  value={String(values.rookieRounds)}
                  error={errorFor("rookieRounds")}
                  onChange={(value) => set("rookieRounds", Number(value) as RoomSettings["rookieRounds"])}
                />
              )}
              <ChoiceTiles
                id={`${id}-seats`}
                legend="Team order"
                options={[
                  { value: "random", title: "Random", help: "Shuffled when the draft starts" },
                  { value: "manual", title: "By hand", help: "You set it in the lobby" },
                ]}
                value={values.seatOrder}
                error={errorFor("seatOrder")}
                onChange={(value) => set("seatOrder", value as RoomSettings["seatOrder"])}
              />
              {make && (
                <div role="group" aria-labelledby={`${id}-list`} aria-describedby={`${id}-list-help`} className="space-y-2">
                  <p id={`${id}-list`} className="text-[15px] font-bold text-ink">
                    Your list order
                  </p>
                  <p id={`${id}-list-help`} className="text-sm text-ink-muted">
                    Only changes your own list. You can switch it any time in the room.
                  </p>
                  <OrderControl
                    mode="setup"
                    choice={ordering}
                    onChoose={(choice) => {
                      setOrdering(choice);
                      setBoardName(null);
                    }}
                    sourceName={make.sourceName}
                    formats={namedFormats}
                    roomFormat={namedFormats.find((f) => f.slug === formatSlug) ?? NO_FORMAT}
                    adpAsOf={make.adpDates?.[formatSlug]?.date ?? null}
                    adpSinceAtLeast={make.adpDates?.[formatSlug]?.changed === false}
                    adpUnread={make.adpDates === null || make.adpDates?.[formatSlug] === null}
                    // Unknown membership draws no lock and no offer.
                    boardAccess={make.boardOffer === "member" || make.boardOffer === "unknown"}
                    boardName={boardName}
                    mineSlot={(close, done) => boardSlot("mine", close, done)}
                    staffSlot={(close, done) => boardSlot("staff", close, done)}
                  />
                </div>
              )}
            </>,
          )}

          {section(
            5,
            <>
              <div>
                <label className="ss-field-label" htmlFor={`${id}-name`}>
                  Room name
                </label>
                <input
                  id={`${id}-name`}
                  type="text"
                  className="ss-field"
                  maxLength={ROOM_NAME_MAX_LENGTH}
                  value={values.roomName}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? `${id}-name-error` : undefined}
                  onChange={(event) => {
                    setNameEdited(true);
                    set("roomName", event.target.value);
                  }}
                />
                {nameError && (
                  <p id={`${id}-name-error`} className="mt-1 text-sm text-flare-ink">
                    {nameError}
                  </p>
                )}
              </div>
              <ChoiceTiles
                id={`${id}-watch`}
                legend="Who can watch"
                options={[
                  { value: "anyone", title: "Anyone with the link", help: "They need to sign in" },
                  { value: "seated", title: "Drafters only", help: "Only people with a team" },
                ]}
                value={values.watch}
                error={errorFor("watch")}
                onChange={(value) => set("watch", value as RoomSettings["watch"])}
              />
              <ChoiceTiles
                id={`${id}-chat`}
                legend="Chat"
                options={[
                  { value: "on", title: "On", help: "People can send messages" },
                  { value: "off", title: "Off", help: "No messages" },
                ]}
                value={values.chat ? "on" : "off"}
                error={errorFor("chat")}
                onChange={(value) => set("chat", value === "on")}
              />
            </>,
          )}

          <div className={`space-y-3 pt-4 ${wideOnly}`}>
            {step < SETUP_STEPS.length && (
              <p className="text-sm text-ink">{`${totalPicks} picks. ${values.teams} teams, ${values.rounds} rounds.`}</p>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              {!edit && step === steps[0] && (
                <button type="submit" className="ss-btn ss-btn-lamp" aria-disabled={busy ? true : undefined}>
                  {busy ? "Creating" : "Create the room now"}
                </button>
              )}
              {step !== steps[0] && (
                <button type="button" className="ss-btn ss-btn-outline" onClick={() => goTo(step - 1)}>
                  Back
                </button>
              )}
              {step < SETUP_STEPS.length && (
                <button type="button" className="ss-btn ml-auto" onClick={() => goTo(step + 1)}>
                  {`Next: ${SETUP_STEPS[step]}`}
                </button>
              )}
            </div>
          </div>
        </div>

        {edit ? (
          <div className="space-y-2 pt-4">
            <button
              type="submit"
              className="ss-btn ss-btn-lamp w-full"
              aria-disabled={busy ? true : undefined}
              aria-describedby={`${id}-save-help`}
            >
              {busy ? "Saving" : "Save settings"}
            </button>
            <p id={`${id}-save-help`} className="text-sm text-ink-muted">
              Everyone in the room sees the change.
            </p>
          </div>
        ) : (
          <RoomSummary
            className={step === SETUP_STEPS.length ? "" : "hidden lg:block"}
            roomName={values.roomName}
            totalPicks={totalPicks}
            busy={busy}
            rows={[
              { label: "Type", value: kind.label },
              { label: "Format", value: fromLeague ? formatWords : (format?.displayName ?? NO_FORMAT.displayName) },
              { label: "Teams", value: String(values.teams) },
              { label: "Rounds", value: String(values.rounds) },
              {
                label: "Order",
                value: { snake: "Snake", snake_3rr: "Snake with 3RR", linear: "Linear" }[values.draftOrder],
              },
              { label: "Clock", value: pickTimerWords(values.pickTimerSeconds) },
              { label: "Out of time", value: values.cpuAutopick ? "Computer picks" : "Draft waits" },
              {
                label: "Rookie picks",
                value: values.rookiePicks
                  ? `${values.teams * values.rookieRounds} picks, ${props.rookieClassYear} 1.01 to ${values.rookieRounds}.${values.teams}`
                  : "Left out",
              },
              { label: "Watching", value: values.watch === "anyone" ? "Anyone with the link" : "Drafters only" },
              { label: "Chat", value: values.chat ? "On" : "Off" },
            ]}
          />
        )}
      </div>
    </form>
  );

  /** The rows with the note worked out for the format now chosen. */
  function noted<Row extends SetupBoardRow>(rows: readonly Row[] | null): Row[] | null {
    return (
      rows?.map((row) => {
        const other = row.formatSlug && row.formatSlug !== formatSlug && row.formatName;
        const notes = [other ? `Built for ${row.formatName}` : null, row.mismatch].filter(Boolean);
        return { ...row, mismatch: notes.join(". ") || null };
      }) ?? null
    );
  }

  /** What opens under a board row: the offer without access, else the boards. */
  function boardSlot(which: "mine" | "staff", close: () => void, done: () => void) {
    // Unknown membership shows nothing, unless the page has words for it.
    const offer = make!.boardOffer;
    if (offer !== "member" && !(offer === "unknown" && make!.boardsProblem)) {
      return <PlusOrderOffer kind={which} mode="setup" state={offer} onClose={close} />;
    }
    const shared = {
      mode: "setup" as const,
      // There is no room yet, so there is nothing to refresh.
      inUseBoardId: null,
      onBack: close,
      onDone: done,
      problem: make!.boardsProblem,
      onUse: async (boardId: string) => {
        const rows: readonly BoardPickerRow[] = (which === "mine" ? make!.myBoards : make!.staffBoards) ?? [];
        setOrdering({ id: which === "mine" ? "my_board" : "staff_board", boardId });
        setBoardName(rows.find((row) => row.boardId === boardId)?.name ?? null);
        return { skippedPlayers: 0 };
      },
    };
    return which === "mine" ? (
      <BoardPicker {...shared} kind="mine" rows={noted(make!.myBoards)} />
    ) : (
      <BoardPicker {...shared} kind="staff" rows={noted(make!.staffBoards)} />
    );
  }
}
