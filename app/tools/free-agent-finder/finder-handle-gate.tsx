"use client";

import type { ReactNode } from "react";
import { SleeperHandleGate } from "@/components/sleeper-handle/handle-gate";
import { pickGateSlot } from "@/components/sleeper-handle/gate-slot";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import type { IdentityCardStatus } from "@/components/sleeper-handle/identity-card";
import type { HandleGateState } from "@/lib/sleeper-handle/types";

/**
 * The Free Agent Finder page's half of the shared handle gate.
 *
 * `SleeperHandleGate` takes a `renderForm` function and the page is a server
 * component, which cannot hand one over. The page passes its sign-in card and
 * its connect card as rendered nodes, and this file does the wiring on the
 * client (the same seam as League Pulse's pulse-handle-gate.tsx).
 *
 * A guest gets the sign-in card and NO username form: the search needs a
 * session, and so does saving. The gate puts the save notice under whichever
 * card is on screen. A saved reader gets the identity card with the plain save
 * form behind Change. Plain, not the focus-handing one: the search box is
 * already on screen.
 */
export function FinderHandleGate({
  state,
  nextPath,
  status,
  statusMessage,
  signInCard,
  connectCard,
}: {
  state: HandleGateState;
  nextPath: string;
  status: IdentityCardStatus;
  statusMessage: string | null;
  signInCard: ReactNode;
  connectCard: ReactNode;
}) {
  return (
    <SleeperHandleGate
      state={state}
      toolName="the Free Agent Finder"
      nextPath={nextPath}
      headingLevel={2}
      compact
      status={status}
      statusMessage={statusMessage}
      renderForm={({ handle }) =>
        pickGateSlot<ReactNode>(state, {
          guest: signInCard,
          unsaved: connectCard,
          saved: (
            <SaveHandleForm
              defaultUsername={handle?.username}
              submitLabel="Save username"
            />
          ),
        })
      }
    />
  );
}
