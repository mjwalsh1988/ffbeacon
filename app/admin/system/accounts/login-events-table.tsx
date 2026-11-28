import { formatEastern } from "@/lib/datetime";
import type { LoginEventEntry } from "@/lib/account-tracking/store";
import { ROW_CLASS, methodLabel } from "./labels";
import { StackedCell } from "./stacked-cell";
import { StackedTable } from "./stacked-table";

const COLUMNS = ["Time", "Account", "Method", "Where from", "Browser"];

/** How much of the address key is shown. Enough to see two rows match. */
const ADDRESS_KEY_CHARS = 12;

/**
 * One page of sign-ins, newest first. A real table from the md breakpoint up
 * and a stack of labeled cards below it (see ./labels.ts).
 *
 * The address key is the start of a salted hash, never an address. Two
 * sign-ins from the same address show the same key.
 */
export function LoginEventsTable({
  events,
  caption,
}: {
  events: LoginEventEntry[];
  caption: string;
}) {
  return (
    <StackedTable
      caption={caption}
      regionLabel="Recent sign-ins table, scrollable on a wide layout"
      columns={COLUMNS}
    >
      {events.map((event) => (
        <tr key={event.id} role="row" className={ROW_CLASS}>
          <StackedCell label="Time" rowHeader>
            {formatEastern(event.occurredAt)}
          </StackedCell>
          <StackedCell label="Account">
            <span className="block break-all">{event.email ?? "No email address on file"}</span>
            <span className="block break-all font-mono text-xs text-ink-subtle">
              Account id {event.userId}
            </span>
          </StackedCell>
          <StackedCell label="Method">{methodLabel(event.method)}</StackedCell>
          <StackedCell label="Where from">
            <span className="block">
              {event.country ? `Country ${event.country}` : "No country recorded"}
              {event.networkNumber ? `, network number ${event.networkNumber}` : ""}
            </span>
            <span className="block font-mono text-xs text-ink-subtle">
              {event.addressHash
                ? `Address key ${event.addressHash.slice(0, ADDRESS_KEY_CHARS)}`
                : "No address key recorded"}
            </span>
          </StackedCell>
          <StackedCell label="Browser">
            <span className="block break-words text-xs text-ink-muted md:max-w-xs">
              {event.userAgent ?? "No browser recorded"}
            </span>
          </StackedCell>
        </tr>
      ))}
    </StackedTable>
  );
}
