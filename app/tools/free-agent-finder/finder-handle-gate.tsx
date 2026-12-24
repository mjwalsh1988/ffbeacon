"use client";

import { useId, useState, type ReactNode } from "react";
import { SleeperHandleGate } from "@/components/sleeper-handle/handle-gate";
import { pickGateSlot } from "@/components/sleeper-handle/gate-slot";
import { SleeperUsernameForm } from "@/components/sleeper-handle/sleeper-username-form";
import type { IdentityCardStatus } from "@/components/sleeper-handle/identity-card";
import { useFullPageLoad } from "@/components/use-full-page-load";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import type { HandleGateState } from "@/lib/sleeper-handle/types";

/**
 * The Free Agent Finder page's half of the shared handle gate.
 *
 * `SleeperHandleGate` takes a `renderForm` function and the page is a server
 * component, which cannot hand one over, so this file does the wiring on the
 * client (the same seam as League Pulse's pulse-handle-gate.tsx).
 *
 * A guest gets the sign-in card and NO username form: the search needs a
 * session. A signed-in reader can look up any username, which reopens the page
 * on `?username=` and saves nothing. While they have nothing saved, the gate
 * puts the separate save form under it.
 */
export function FinderHandleGate({
  state,
  path,
  status,
  statusMessage,
  signInCard,
}: {
  state: HandleGateState;
  path: string;
  status: IdentityCardStatus;
  statusMessage: string | null;
  signInCard: ReactNode;
}) {
  const unsaved = state.kind === "member-unsaved";
  const lookupForm = <FinderLookupForm path={path} />;
  return (
    <SleeperHandleGate
      state={state}
      toolName="the Free Agent Finder"
      nextPath={path}
      headingLevel={unsaved ? 3 : 2}
      compact
      status={status}
      statusMessage={statusMessage}
      clearHref={path}
      renderForm={() =>
        pickGateSlot<ReactNode>(state, {
          guest: signInCard,
          unsaved: lookupForm,
          saved: lookupForm,
        })
      }
    />
  );
}

function FinderLookupForm({ path }: { path: string }) {
  const id = useId();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useFullPageLoad();

  return (
    <SleeperUsernameForm
      idPrefix={id}
      value={username}
      onChange={setUsername}
      pending={loading}
      error={error}
      submitLabel="Search their leagues"
      onSubmit={() => {
        const name = normalizeSleeperHandle(username);
        if (!name) {
          setError(INVALID_HANDLE_MESSAGE);
          return;
        }
        setError(null);
        setLoading(true);
        window.location.assign(`${path}?${new URLSearchParams({ username: name })}`);
      }}
    />
  );
}
