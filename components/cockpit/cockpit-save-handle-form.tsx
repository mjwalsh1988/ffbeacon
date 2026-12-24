"use client";

import { useContext } from "react";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import type { SleeperSaveLimit } from "@/lib/sleeper-handle/types";
import { CockpitLeagueAreaContext } from "@/components/cockpit/cockpit-league-area";

/**
 * The cockpit home's one-step form: SaveHandleForm, plus one thing. When the
 * save succeeds it tells the league area around it, so focus can follow the
 * reader to the league list that replaces this form (cockpit-league-area.tsx).
 * Outside a league area it is the plain form.
 */
export function CockpitSaveHandleForm({ limit }: { limit?: SleeperSaveLimit | null }) {
  const onSaved = useContext(CockpitLeagueAreaContext);
  return (
    <SaveHandleForm
      limit={limit}
      label="Your own Sleeper username"
      submitLabel="Save and open my Signal"
      onSaved={onSaved ?? undefined}
    />
  );
}
