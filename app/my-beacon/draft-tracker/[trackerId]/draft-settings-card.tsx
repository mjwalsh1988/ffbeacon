"use client";

/**
 * The answers from the wizard, settled, at the top of the board.
 *
 * Once the setup questions are answered they stop being questions: they become
 * four facts about this draft that the reader can glance at and stop thinking
 * about. This card is where they live, so the board underneath is only ever the
 * list and the buttons.
 *
 * ORDER IS THE ONE THAT STAYS LIVE. Rules, tracking and the room are decided
 * before the first pick and cannot change afterwards without invalidating the
 * picks already recorded. Ordering is a view of the same list, so it stays
 * editable, and it sits here with the other three rather than floating above the
 * table: the reader looks for "how is this sorted" among the draft's settings,
 * not among its controls.
 *
 * Reading and changing are separate states on purpose. The row reads as a fact
 * until the reader asks to change it, which keeps three buttons out of the
 * card for the ninety percent of drafts that never re-sort.
 */

import { useId, useState } from "react";
import { Pencil, Tag } from "lucide-react";
import { DRAFT_ORDERS, orderHelp, orderLabel } from "@/lib/draft-tracker/order";
import type { DraftOrder, TrackingMode } from "@/lib/draft-tracker/types";
import { TRACKING_TITLE } from "@/lib/draft-tracker/wizard";

export function DraftSettingsCard({
  formatLabel,
  sourceLabel,
  orderBy,
  trackingMode,
  teamCount,
  myTeamLabel,
  onChangeOrder,
  onNameTeams,
}: {
  formatLabel: string;
  sourceLabel: string;
  orderBy: DraftOrder;
  trackingMode: TrackingMode;
  teamCount: number;
  myTeamLabel: string;
  onChangeOrder: (order: DraftOrder) => void;
  /** Only passed when the reader is tracking the whole room. */
  onNameTeams?: () => void;
}) {
  const orderGroupId = useId();
  const [editingOrder, setEditingOrder] = useState(false);

  return (
    <div className="border-t-3 border-line pt-3">
      <dl className="grid gap-x-6 sm:grid-cols-2">
        <Fact label="Rules" value={formatLabel} hint={`Values from ${sourceLabel}`} />
        <Fact
          label="Tracking"
          value={TRACKING_TITLE[trackingMode]}
          hint={
            trackingMode === "all"
              ? `${teamCount} teams, you are ${myTeamLabel}`
              : `${teamCount} teams, yours is the only roster kept`
          }
        />

        {/* Order: a fact, with a way in. */}
        <div className="border-b border-line py-2 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <dt className="ss-label text-ink-subtle">Order</dt>
              <dd className="mt-0.5 text-base font-semibold text-ink">
                {orderLabel(orderBy, sourceLabel)}
              </dd>
            </div>
            <button
              type="button"
              onClick={() => setEditingOrder((open) => !open)}
              aria-expanded={editingOrder}
              aria-controls={orderGroupId}
              className="ss-btn ss-btn-outline ss-btn-sm shrink-0"
            >
              <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
              Change order
            </button>
          </div>

          <div id={orderGroupId} hidden={!editingOrder}>
            <fieldset className="mt-3 pt-1">
              <legend className="sr-only">Order the board by</legend>
              <div className="flex flex-wrap">
                {DRAFT_ORDERS.map((value) => {
                  const active = orderBy === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeOrder(value)}
                      className="ss-seg -ml-0.5 first:ml-0"
                    >
                      {orderLabel(value, sourceLabel)}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-ink-subtle">
                {orderHelp(orderBy, sourceLabel)} Changing it loses no picks.
              </p>
            </fieldset>
          </div>
        </div>
      </dl>

      {onNameTeams && (
        <button
          type="button"
          onClick={onNameTeams}
          className="ss-btn ss-btn-outline ss-btn-sm mt-3"
        >
          <Tag aria-hidden="true" className="h-4 w-4" />
          Name the teams
        </button>
      )}
    </div>
  );
}

function Fact({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="border-b border-line py-2">
      <dt className="ss-label text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold text-ink">
        {value}
        <span className="mt-0.5 block text-sm font-normal leading-tight text-ink-muted">
          {hint}
        </span>
      </dd>
    </div>
  );
}
