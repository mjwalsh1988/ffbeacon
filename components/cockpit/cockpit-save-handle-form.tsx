"use client";

import { useContext } from "react";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import { CockpitLeagueAreaContext } from "@/components/cockpit/cockpit-league-area";

/**
 * The cockpit home's one-step form: SaveHandleForm, plus one thing. When the
 * save succeeds it tells the league area around it, so focus can follow the
 * reader to the league list that replaces this form (cockpit-league-area.tsx).
 * Outside a league area it is the plain form.
 */
export function CockpitSaveHandleForm() {
  const onSaved = useContext(CockpitLeagueAreaContext);
  return (
    <SaveHandleForm
      label="Your Sleeper username"
      submitLabel="Save and open my cockpit"
      onSaved={onSaved ?? undefined}
    />
  );
}
