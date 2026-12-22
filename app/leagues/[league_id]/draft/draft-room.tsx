"use client";

import { useCallback, type ComponentProps, type MouseEvent } from "react";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import type { OnTheClockClient } from "@/app/tools/on-the-clock/on-the-clock-client";
import { ROOM_VIEWS, parseRoomView, type ViewId } from "@/app/tools/on-the-clock/room-views";
import type { LeagueCard } from "@/lib/on-the-clock/types";
import { draftViewHref, draftViewPush } from "./draft-view-href";

/** The room is loaded on its own, out of the other league pages' bundle. */
const Room = dynamic(
  () =>
    import("@/app/tools/on-the-clock/on-the-clock-client").then((m) => m.OnTheClockClient),
  {
    loading: () => (
      // Not a live region: the room's own loading card announces this.
      <p className="mt-6 text-base text-ink">Loading the draft room.</p>
    ),
  },
);

type RoomProps = Omit<
  ComponentProps<typeof OnTheClockClient>,
  "masthead" | "rail" | "controlledView" | "onSelectView" | "initialLeague" | "backHref"
>;

/**
 * The draft room inside a league page. The view lives in `?view=`, changed with
 * pushState, so moving between views asks the server for nothing.
 */
export function DraftRoom({
  backHref,
  league,
  ...roomProps
}: RoomProps & { backHref: string; league: LeagueCard }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = parseRoomView(searchParams.get("view"));
  const search = searchParams.toString();

  const selectView = useCallback((next: ViewId) => {
    const href = draftViewPush(window.location.pathname, window.location.search, next);
    if (href !== null) window.history.pushState(null, "", href);
  }, []);

  function onViewClick(event: MouseEvent<HTMLAnchorElement>, next: ViewId) {
    // A modified click opens the link the browser's way (a new tab, say).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (next !== view) selectView(next);
  }

  return (
    <>
      <nav aria-label="Draft room views">
        <ul className="flex flex-wrap gap-2">
          {ROOM_VIEWS.map((item) => (
            <li key={item.id}>
              <a
                href={draftViewHref(pathname, search, item.id)}
                aria-current={item.id === view ? "page" : undefined}
                className="ss-seg"
                onClick={(event) => onViewClick(event, item.id)}
              >
                {/* The league's own jobs already have a "Trades" link. */}
                {item.id === "history" ? "Draft trades" : item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-6">
        <Room
          {...roomProps}
          key={league.draftId}
          initialLeague={league}
          rail="none"
          controlledView={view}
          onSelectView={selectView}
          backHref={backHref}
          masthead={null}
        />
      </div>
    </>
  );
}
