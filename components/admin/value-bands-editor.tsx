"use client";

import { useId, useRef, useState, useTransition } from "react";
import { upsertValueBand } from "@/app/admin/beacon/actions";
import { answerOr, LOST_SAVE } from "@/lib/lost-connection";

type Band = {
  id: string;
  position: string;
  format_config_id: string | null;
  floor: number;
  ceiling: number;
};
type Format = { id: string; slug: string };

const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"];

/**
 * Refuses a blank floor or ceiling: says which, marks that box and moves focus
 * to it, so a second press is read out again.
 */
function useBlankCheck(floor: string, ceiling: string, clearStatus: () => void) {
  const [refused, setRefused] = useState(false);
  const floorRef = useRef<HTMLInputElement>(null);
  const ceilingRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const box = (text: string) => {
    const invalid = refused && !text.trim();
    return { "aria-invalid": invalid || undefined, "aria-describedby": invalid ? errorId : undefined };
  };
  return {
    errorId,
    floorProps: { ref: floorRef, ...box(floor) },
    ceilingProps: { ref: ceilingRef, ...box(ceiling) },
    typed: () => {
      if (refused) clearStatus();
      setRefused(false);
    },
    /** The message for a blank, or null when both boxes are filled. */
    check: (): string | null => {
      const noFloor = !floor.trim();
      const noCeiling = !ceiling.trim();
      setRefused(noFloor || noCeiling);
      if (!noFloor && !noCeiling) return null;
      (noFloor ? floorRef : ceilingRef).current?.focus();
      if (noFloor && noCeiling) return "Enter a floor and a ceiling.";
      return noFloor ? "Enter a floor." : "Enter a ceiling.";
    },
  };
}

/** Edit global + per-format position value bands, and add new per-format overrides. */
export function ValueBandsEditor({ bands, formats }: { bands: Band[]; formats: Format[] }) {
  const slugById = new Map(formats.map((f) => [f.id, f.slug]));
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto ss-scroll">
        <table className="ss-table w-full">
          <caption className="sr-only">Position value bands</caption>
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-ink-subtle">
              <th scope="col">Position</th>
              <th scope="col">Scope</th>
              <th scope="col">Floor</th>
              <th scope="col">Ceiling</th>
              <th scope="col">Save</th>
            </tr>
          </thead>
          <tbody>
            {bands.map((b) => (
              <BandRow
                key={b.id}
                position={b.position}
                formatConfigId={b.format_config_id}
                scopeLabel={b.format_config_id ? (slugById.get(b.format_config_id) ?? "format") : "Global default"}
                floor={b.floor}
                ceiling={b.ceiling}
              />
            ))}
          </tbody>
        </table>
      </div>
      <AddOverride formats={formats} />
    </div>
  );
}

function BandRow({
  position, formatConfigId, scopeLabel, floor, ceiling,
}: {
  position: string; formatConfigId: string | null; scopeLabel: string; floor: number; ceiling: number;
}) {
  const [f, setF] = useState(String(floor));
  const [c, setC] = useState(String(ceiling));
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<string | null>(null);
  const blank = useBlankCheck(f, c, () => setStatus(null));
  return (
    <tr>
      <td className="font-medium text-ink">{position}</td>
      <td className="text-ink-muted">{scopeLabel}</td>
      <td>
        <input {...blank.floorProps} aria-label={`${position} ${scopeLabel} floor`} type="number" value={f}
          onChange={(e) => { setF(e.target.value); blank.typed(); }}
          className="ss-field w-24" />
      </td>
      <td>
        <input {...blank.ceilingProps} aria-label={`${position} ${scopeLabel} ceiling`} type="number" value={c}
          onChange={(e) => { setC(e.target.value); blank.typed(); }}
          className="ss-field w-24" />
      </td>
      <td>
        <button type="button" disabled={pending}
          onClick={() => {
            const problem = blank.check();
            if (problem) {
              setStatus(problem);
              return;
            }
            start(async () => {
              setStatus(null);
              const res = await answerOr(
                () => upsertValueBand({ position, formatConfigId, floor: f, ceiling: c }),
                LOST_SAVE,
              );
              setStatus(res.ok ? "Saved" : res.error);
            });
          }}
          className="ss-btn ss-btn-outline ss-btn-sm">
          {pending ? "..." : "Save"}
        </button>
        <span id={blank.errorId} aria-live="polite" className="ml-2 text-xs text-ink-muted">{status}</span>
      </td>
    </tr>
  );
}

function AddOverride({ formats }: { formats: Format[] }) {
  const [position, setPosition] = useState("TE");
  const [formatId, setFormatId] = useState(formats[0]?.id ?? "");
  const [floor, setFloor] = useState("0");
  const [ceiling, setCeiling] = useState("10000");
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<string | null>(null);
  const blank = useBlankCheck(floor, ceiling, () => setStatus(null));

  return (
    <form
      className="flex flex-wrap items-end gap-3 border-b border-line-soft py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const problem = blank.check();
        if (problem) {
          setStatus(problem);
          return;
        }
        start(async () => {
          setStatus(null);
          const res = await answerOr(
            () => upsertValueBand({ position, formatConfigId: formatId || null, floor, ceiling }),
            LOST_SAVE,
          );
          setStatus(res.ok ? "Override saved." : res.error);
        });
      }}
    >
      <p className="w-full text-sm font-semibold text-ink">Add per-format override</p>
      <label className="text-xs text-ink-muted">Position
        <select value={position} onChange={(e) => setPosition(e.target.value)} className="ss-field mt-1 block">
          {POSITIONS.map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted">Format
        <select value={formatId} onChange={(e) => setFormatId(e.target.value)} className="ss-field mt-1 block">
          {formats.map((f) => <option key={f.id} value={f.id}>{f.slug}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted">Floor
        <input {...blank.floorProps} type="number" value={floor} onChange={(e) => { setFloor(e.target.value); blank.typed(); }} className="ss-field mt-1 block w-24" />
      </label>
      <label className="text-xs text-ink-muted">Ceiling
        <input {...blank.ceilingProps} type="number" value={ceiling} onChange={(e) => { setCeiling(e.target.value); blank.typed(); }} className="ss-field mt-1 block w-24" />
      </label>
      <button type="submit" disabled={pending} className="ss-btn ss-btn-outline ss-btn-sm">
        {pending ? "Saving..." : "Add override"}
      </button>
      <span id={blank.errorId} aria-live="polite" className="text-xs text-ink-muted">{status}</span>
    </form>
  );
}
