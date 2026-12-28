/**
 * Depth (plan 9.6): the whole roster by position, each player with value,
 * position rank, call and a starter mark; then injured reserve and the taxi
 * squad when either holds anyone; then defenders and specialists, who carry
 * no market value and get no call. Ruled rows, no boxes.
 */

import { positionHeading } from "@/lib/site";
import type { BlueprintPlayer, BlueprintView } from "@/lib/league-blueprint/types";
import { CallTag } from "./call-tag";
import { posRank, SUBLIST_HEADING } from "./bits";
import { PlayerCell, ValueStack } from "./player-cell";
import { RULED, SheetSection } from "./sheet";

function Row({ p, view, starter }: { p: BlueprintPlayer; view: BlueprintView; starter: boolean }) {
  const call = view.calls[p.id];
  const rank = posRank(p);
  return (
    <li className="flex items-center gap-3 py-3">
      <PlayerCell
        p={p}
        extra={
          <>
            {rank && (
              <span className="whitespace-nowrap font-mono tabular-nums">
                <span className="sr-only">position rank </span>
                {rank}
              </span>
            )}
            {starter && <span className="font-semibold text-ink">Starter</span>}
          </>
        }
      />
      <ValueStack value={p.value}>{call && <CallTag call={call} />}</ValueStack>
    </li>
  );
}

function Group({ title, ids, view }: { title: string; ids: string[]; view: BlueprintView }) {
  const starters = new Set(view.depth.starterIds);
  return (
    <div className="min-w-0">
      <h3 className={SUBLIST_HEADING}>{title}</h3>
      {ids.length === 0 ? (
        <p className="mt-2 text-xs text-ink-subtle">Nobody rostered.</p>
      ) : (
        <ul role="list" className={`mt-2 ${RULED}`}>
          {ids.map((id) => view.players[id] && <Row key={id} p={view.players[id]} view={view} starter={starters.has(id)} />)}
        </ul>
      )}
    </div>
  );
}

export function DepthLists({ view, number }: { view: BlueprintView; number: string }) {
  const d = view.depth;
  return (
    <SheetSection id="bp-depth" number={number} title="Depth" helper="The whole roster by position. Starter marks this week's starting lineup.">
      <div className="grid items-start gap-x-10 gap-y-8 body-md:grid-cols-2">
        {d.groups.map((g) => (
          <Group key={g.position} title={positionHeading(g.position, "plural")} ids={g.playerIds} view={view} />
        ))}
      </div>
      {(d.reserveIds.length > 0 || d.taxiIds.length > 0 || d.otherIds.length > 0) && (
        <div className="mt-8 grid items-start gap-x-10 gap-y-8 body-md:grid-cols-2">
          {d.reserveIds.length > 0 && <Group title="Injured reserve" ids={d.reserveIds} view={view} />}
          {d.taxiIds.length > 0 && <Group title="Taxi squad" ids={d.taxiIds} view={view} />}
          {d.otherIds.length > 0 && <Group title="Defense and specialists" ids={d.otherIds} view={view} />}
        </div>
      )}
    </SheetSection>
  );
}
