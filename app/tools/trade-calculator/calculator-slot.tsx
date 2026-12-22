import { Suspense, type ComponentProps, type ComponentType } from "react";
import { RememberLeagueSlot } from "@/components/cockpit/remember-league-slot";
import { refuseLeagueView } from "@/components/league-view-refused";
import { CalculatorLeaguePicker } from "@/components/trade-builder/calculator-league-picker";
import { LeagueCheckBuilder } from "@/components/trade-builder/league-check-builder";
import { gateViewer, type SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import { signedInUserId } from "@/lib/sleeper-handle/resolve";
import { createClient } from "@/lib/supabase/server";
import {
  resolveCalculatorLeague,
  type CalculatorLeagueParams,
} from "@/lib/trade-builder/resolve-calculator-league";
import type { SignalCheckWorkspace } from "./signal-check-workspace";

type WorkspaceProps = ComponentProps<typeof SignalCheckWorkspace>;

/**
 * The builder's place on the page with cockpit.oneBuilder on: a stored league,
 * or the open workspace with the league picker under it. Its own component so
 * the page does not wait on the league reads.
 */
export async function CalculatorSlot({
  params,
  savedHandle,
  Workspace,
  workspaceProps,
}: {
  params: CalculatorLeagueParams;
  savedHandle: SavedSleeperHandle | null;
  Workspace: ComponentType<WorkspaceProps>;
  workspaceProps: WorkspaceProps;
}) {
  const calculator = await resolveCalculatorLeague(params, {
    userId: await signedInUserId(await createClient()),
    savedUsername: savedHandle?.username ?? null,
    savedHandle,
    // The league page gate. Its refusal screen is not shown here: the page
    // stays up in open mode with a notice.
    allowLeague: async (id) => (await refuseLeagueView(id)) === null,
  });

  if (calculator.mode === "league") {
    // Only a league seen through the reader's own saved handle is remembered,
    // never one opened as somebody else (another name, or another team's id).
    const ownView =
      calculator.signedIn &&
      savedHandle !== null &&
      calculator.linkUsername === null &&
      (params.user === undefined || params.user === savedHandle.sleeperUserId);
    return (
      <>
        {/* A league chosen here becomes the member's current one, and the
            "Working in" bar is told so. The slot decides on the server and the
            action checks ownership again; it paints nothing. */}
        {ownView && (
          <Suspense fallback={null}>
            <RememberLeagueSlot
              sleeperLeagueId={calculator.league.sleeperLeagueId}
              viewer={gateViewer({ kind: "member-saved", handle: savedHandle })}
              announce
            />
          </Suspense>
        )}
        <LeagueCheckBuilder
          key={calculator.league.sleeperLeagueId}
          league={calculator.league}
          signedIn={calculator.signedIn}
          username={calculator.linkUsername}
          noLeagueHref={calculator.noLeagueHref}
          staleRosters={calculator.staleRosters}
        />
      </>
    );
  }
  return (
    <>
      <Workspace {...workspaceProps} />
      <div className="mt-10 border-t border-line pt-6">
        <CalculatorLeaguePicker {...calculator.picker} headingLevel={3} />
      </div>
    </>
  );
}
