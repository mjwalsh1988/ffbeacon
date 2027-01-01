"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { formatEasternLongDate } from "@/lib/datetime";
import type { OrderingSelection } from "@/lib/mock-draft/types";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * How a member orders their own list (design spec 6.5). The two board rows open
 * a slot the caller fills: the Beacon Plus offer without access, the board
 * picker with it. This imports neither.
 */

type BoardKind = "mine" | "staff";

export interface OrderControlProps {
  mode: "setup" | "list" | "tray";
  choice: OrderingSelection;
  /** Resolve false when the choice was not saved. This component says which. */
  onChoose: (
    choice: OrderingSelection,
  ) => void | boolean | Promise<boolean | void>;
  /** The default source's display name, as in "{FF Beacon} rankings". */
  sourceName: string;
  /** Dynasty formats the reader may rank by. */
  formats: readonly { slug: string; displayName: string }[];
  roomFormat: { slug: string; displayName: string };
  /** When the ADP last changed. Null when there is none. */
  adpAsOf: string | null;
  /** No change was found back to adpAsOf. */
  adpSinceAtLeast?: boolean;
  /** The date could not be read, which is not the same as having none. */
  adpUnread?: boolean;
  boardAccess: boolean;
  /** The imported board in use. */
  boardName: string | null;
  /** close goes back to the orders. done closes the whole panel, after a choice. */
  mineSlot: (close: () => void, done: () => void) => ReactNode;
  staffSlot: (close: () => void, done: () => void) => ReactNode;
  /** "Your list order did not change. Try again." and the like. */
  error?: string | null;
}

/** The name of a rankings format that is not the room's own, else null. */
export function otherFormatName(
  choice: OrderingSelection,
  formats: OrderControlProps["formats"],
  roomFormat: OrderControlProps["roomFormat"],
): string | null {
  if (
    choice.id !== "values" ||
    !choice.formatSlug ||
    choice.formatSlug === roomFormat.slug
  ) {
    return null;
  }
  return (
    formats.find((format) => format.slug === choice.formatSlug)?.displayName ??
    null
  );
}

export function orderName(
  choice: OrderingSelection,
  sourceName: string,
  boardName: string | null,
  formatName: string | null = null,
): string {
  switch (choice.id) {
    case "values":
      return formatName
        ? `${sourceName} rankings, ${formatName}`
        : `${sourceName} rankings`;
    case "adp":
      return "Sleeper ADP";
    case "name":
      return "A to Z";
    case "my_board":
      return boardName ?? "My rankings";
    case "staff_board":
      return boardName ?? "Staff rankings";
  }
}

const NOT_SAVED = "Your list order did not change. Try again.";

const ROW =
  "flex min-h-[52px] w-full items-center justify-between gap-3 px-2 text-left";

/** A date with no time is read at midday, so the zone cannot move it a day. */
function changedOn(adpAsOf: string): string {
  return formatEasternLongDate(
    adpAsOf.length === 10 ? `${adpAsOf}T12:00:00Z` : adpAsOf,
  );
}

export function OrderControl(props: OrderControlProps) {
  const { mode, choice, sourceName, boardAccess, boardName } = props;
  const announcer = useRoomAnnouncer();
  const panelId = useId();
  const formatId = useId();
  const rowId = useId();
  const [panelOpen, setPanelOpen] = useState(false);
  const [board, setBoard] = useState<BoardKind | null>(null);
  const [failed, setFailed] = useState(false);
  /** The format being saved, so the select does not jump back while it is sent. */
  const [sendingSlug, setSendingSlug] = useState<string | null>(null);
  const attempt = useRef(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef<Partial<Record<BoardKind, HTMLButtonElement | null>>>(
    {},
  );
  const setup = mode === "setup";
  /** In the tray the parts join the caller's wrapping line, and the panel has a line of its own. */
  const tray = mode === "tray";
  const ownLine = tray ? "order-last basis-full min-w-0" : "";
  const shown = setup || panelOpen;

  const closePanel = () => {
    setBoard(null);
    if (setup) return;
    setPanelOpen(false);
    buttonRef.current?.focus();
  };

  const save = async (next: OrderingSelection) => {
    const mine = ++attempt.current;
    setFailed(false);
    let saved: boolean;
    try {
      saved = (await props.onChoose(next)) !== false;
    } catch {
      saved = false;
    }
    // Only the latest choice is spoken.
    if (mine !== attempt.current) return;
    setSendingSlug(null);
    setFailed(!saved);
    const format = otherFormatName(next, props.formats, props.roomFormat);
    announcer.polite(
      saved
        ? `Your list is in ${orderName(next, sourceName, boardName, format)} order.`
        : NOT_SAVED,
    );
  };

  const choose = (next: OrderingSelection) => {
    closePanel();
    void save(next);
  };

  const closeBoard = () => {
    const row = board ? rowRefs.current[board] : null;
    setBoard(null);
    row?.focus();
  };

  const name = orderName(choice, sourceName, boardName, otherFormatName(choice, props.formats, props.roomFormat));
  // Short to the eye in the tray. The rest of the name is hidden text.
  const shortName = tray && choice.id === "values" ? sourceName : name;

  const error = props.error ?? (failed ? NOT_SAVED : null);

  const rows: { id: "values" | "adp" | "name"; name: string; help: string }[] =
    [
      {
        id: "values",
        name: `${sourceName} rankings`,
        help: "Our dynasty rankings, updated every morning.",
      },
      {
        id: "adp",
        name: "Sleeper ADP",
        help: `Average draft position: where Sleeper drafters take each player.${
          props.adpAsOf
            ? ` ${props.adpSinceAtLeast ? "Has not changed since at least" : "Last changed"} ${changedOn(props.adpAsOf)}.`
            : props.adpUnread
              ? " The date it last changed did not load."
              : ""
        }`,
      },
      { id: "name", name: "A to Z", help: "By last name." },
    ];

  const boards: {
    kind: BoardKind;
    id: "my_board" | "staff_board";
    name: string;
    help: string;
  }[] = [
    {
      kind: "mine",
      id: "my_board",
      name: "My rankings",
      help: "One of your Beacon Ranker boards.",
    },
    {
      kind: "staff",
      id: "staff_board",
      name: "Staff rankings",
      help: "A board shared by FF Beacon staff.",
    },
  ];

  return (
    <div className={tray ? "contents" : "space-y-2"}>
      {!setup && (
        <button
          ref={buttonRef}
          type="button"
          className={`ss-btn ss-btn-outline ss-btn-sm ${tray ? "max-w-[188px] !px-3" : ""}`}
          aria-expanded={panelOpen}
          aria-controls={panelId}
          onClick={() => {
            setBoard(null);
            setPanelOpen(!panelOpen);
          }}
        >
          <span className={tray ? "relative truncate" : undefined}>
            {`Order: ${shortName}`}
            {shortName !== name && <span className="sr-only">{name.slice(shortName.length)}</span>}
          </span>
        </button>
      )}
      {/* Stays in the page while closed, so aria-controls always points at it. */}
      <div
        id={panelId}
        hidden={!shown}
        role="group"
        aria-label="Order my list by"
        data-tray-panel={tray ? "" : undefined}
        className={`border border-line p-4 ${ownLine}`}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || setup) return;
          event.preventDefault();
          event.stopPropagation();
          closePanel();
        }}
      >
        {shown && (
          <ul role="list">
            {rows.map((row) => {
              const pressed = choice.id === row.id;
              return (
                <li key={row.id} className="border-b border-line-soft">
                  <button
                    type="button"
                    aria-pressed={pressed}
                    aria-labelledby={`${rowId}-${row.id}`}
                    aria-describedby={`${rowId}-${row.id}-help`}
                    className={`${ROW} ${pressed ? "bg-ink text-ground" : "text-ink"}`}
                    onClick={() => {
                      if (row.id !== "values") return choose({ id: row.id });
                      // Already in use: keep the format the member chose.
                      choose(
                        choice.id === "values"
                          ? choice
                          : { id: "values", formatSlug: null },
                      );
                    }}
                  >
                    <span>
                      <span
                        id={`${rowId}-${row.id}`}
                        className="block font-bold"
                      >
                        {row.name}
                      </span>
                      <span
                        id={`${rowId}-${row.id}-help`}
                        className={`block text-sm ${pressed ? "text-ground" : "text-ink-muted"}`}
                      >
                        {row.help}
                      </span>
                    </span>
                    {pressed && (
                      <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
                    )}
                  </button>
                  {row.id === "values" && choice.id === "values" && (
                    <div className="space-y-1 py-3">
                      <label className="ss-field-label" htmlFor={formatId}>
                        Rankings format
                      </label>
                      <select
                        id={formatId}
                        className="ss-field"
                        value={
                          sendingSlug ??
                          choice.formatSlug ??
                          props.roomFormat.slug
                        }
                        onChange={(event) => {
                          const slug = event.target.value;
                          setSendingSlug(slug);
                          void save({
                            id: "values",
                            formatSlug:
                              slug === props.roomFormat.slug ? null : slug,
                          });
                        }}
                      >
                        {props.formats.map((format) => (
                          <option key={format.slug} value={format.slug}>
                            {format.displayName}
                          </option>
                        ))}
                      </select>
                      <p className="text-sm text-ink-muted">
                        {`Changes your list only. The room stays ${props.roomFormat.displayName}.`}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
            {boards.map((row) => {
              const inUse = choice.id === row.id;
              const open = board === row.kind;
              return (
                <li key={row.id} className="border-b border-line-soft">
                  <button
                    ref={(node) => {
                      rowRefs.current[row.kind] = node;
                    }}
                    type="button"
                    aria-expanded={open}
                    aria-labelledby={[
                      `${rowId}-${row.id}`,
                      !boardAccess && `${rowId}-${row.id}-plus`,
                      inUse && `${rowId}-${row.id}-used`,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-describedby={`${rowId}-${row.id}-help`}
                    className={`${ROW} text-ink`}
                    onClick={() => {
                      setBoard(open ? null : row.kind);
                      if (!open && !boardAccess) {
                        announcer.polite(
                          "Beacon Plus offer. Your list order has not changed.",
                        );
                      }
                    }}
                  >
                    <span>
                      <span
                        id={`${rowId}-${row.id}`}
                        className="block font-bold"
                      >
                        {row.name}
                        {boardAccess && (
                          <span className="sr-only">, choose a board</span>
                        )}
                      </span>
                      <span id={`${rowId}-${row.id}-help`} className="block">
                        <span className="block text-sm text-ink-muted">
                          {row.help}
                        </span>
                        {inUse && boardName && (
                          <span className="block text-sm text-ink">
                            {boardName}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {!boardAccess && (
                        <span
                          id={`${rowId}-${row.id}-plus`}
                          className="ss-tag ss-tag-lamp"
                        >
                          Beacon Plus
                        </span>
                      )}
                      {inUse && (
                        <span id={`${rowId}-${row.id}-used`} className="ss-tag">
                          In use
                        </span>
                      )}
                    </span>
                  </button>
                  {open &&
                    (row.kind === "mine" ? props.mineSlot : props.staffSlot)(
                      closeBoard,
                      setup ? closeBoard : closePanel,
                    )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {/* Outside the panel, so it shows while the panel is closed. */}
      {error && (
        <p className={`border-l-4 border-flare-ink pl-3 text-sm ${ownLine}`}>{error}</p>
      )}
    </div>
  );
}
