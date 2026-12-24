/**
 * The rail that stands beside every My Beacon surface.
 *
 * The account facts (ruled rows, no tiles) used to sit on the dashboard. They
 * are true of the account and not of the dashboard, so they live in a rail
 * that follows you down every page, and the dashboard gets its main column
 * back.
 *
 * Presentational server component. Everything it renders is already loaded by
 * the layout.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { ACCOUNT_UNREAD_MESSAGE } from "@/lib/sleeper-handle/types";

export type BeaconRailFacts = {
  /** Short format name, e.g. "Dynasty PPR SF". */
  formatShort: string;
  /** The unabbreviated name, for the accessible reading. */
  formatFull: string;
  sourceDisplay: string;
  /** Custom ranking boards saved to the account. */
  boardCount: number;
  /** The saved Sleeper handle, or null when none is connected. */
  sleeperUsername: string | null;
  /** The saved handle could not be read, so null does not mean none is saved. */
  sleeperUnread?: true;
  /** Sleeper avatar id captured when the handle was saved, or null. */
  sleeperAvatar: string | null;
  /** Month and year the account was created, already formatted. */
  memberSince: string;
  isAdmin: boolean;
};

export function BeaconRail({ facts }: { facts: BeaconRailFacts }) {
  return (
    <>
      <Panel
        eyebrow="Your setup"
        title="Account at a glance"
        helper="Format and source are your saved preferences. Change them from the header."
        headingLevel={2}
      >
        <dl className="grid grid-cols-2 gap-x-4">
          <RailFact
            label="Format"
            value={facts.formatShort}
            valueLabel={facts.formatFull}
            accent="purple"
          />
          <RailFact label="Source" value={facts.sourceDisplay} />
        </dl>

        <dl className="grid">
          <RailFact
            label="Boards"
            value={String(facts.boardCount)}
            hint={facts.boardCount === 1 ? "Custom board" : "Custom boards"}
          />
          <RailFact
            label="Sleeper"
            value={
              facts.sleeperUnread
                ? "Could not be read"
                : facts.sleeperUsername
                  ? `@${facts.sleeperUsername}`
                  : "Not connected"
            }
            /* Decorative: the handle is right beside it as text, so an
               alt-texted second copy would only say the same thing twice. */
            icon={
              facts.sleeperUsername && facts.sleeperAvatar ? (
                <SleeperAvatar
                  avatarId={facts.sleeperAvatar}
                  title=""
                  size={24}
                />
              ) : null
            }
            hint={
              facts.sleeperUnread
                ? ACCOUNT_UNREAD_MESSAGE
                : facts.sleeperUsername
                  ? "Your leagues sync from this handle"
                  : "Add your handle to sync your leagues"
            }
            accent={facts.sleeperUsername ? "cyan" : "muted"}
          />
          <RailFact label="Member since" value={facts.memberSince} accent="muted" />
        </dl>

        <Link
          href="/my-beacon/sleeper-leagues"
          className="mt-4 inline-flex min-h-11 items-center gap-2 text-[15px] font-bold text-ink underline underline-offset-4"
        >
          {facts.sleeperUnread
            ? "Open your Sleeper leagues"
            : facts.sleeperUsername
              ? "Manage your leagues"
              : "Connect your Sleeper account"}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
        <br />
        <Link
          href="/my-beacon/membership"
          className="inline-flex min-h-11 items-center gap-2 text-[15px] font-bold text-ink underline underline-offset-4"
        >
          Your Beacon Plus membership
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </Panel>

      {facts.isAdmin && (
        <Panel eyebrow="Admin access" title="You can run the site" headingLevel={2}>
          <p className="text-[15px] leading-normal text-ink-muted">
            System health, user activity, and every cron run are behind one door.
          </p>
          <Link href="/admin" className="ss-btn ss-btn-violet ss-btn-sm mt-4">
            <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            Open the admin panel
          </Link>
        </Panel>
      )}
    </>
  );
}

/**
 * One fact. The value is a plain string rather than a mono numeral, because
 * half of these are words ("Dynasty PPR SF") and mono at that width wraps them
 * into two lines.
 */
function RailFact({
  label,
  value,
  valueLabel,
  hint,
  icon,
  accent = "cyan",
}: {
  label: string;
  value: string;
  /** Read instead of `value` when the visible text is abbreviated. */
  valueLabel?: string;
  hint?: string;
  /** A decorative mark shown before the value. Never carries meaning of its own. */
  icon?: ReactNode;
  accent?: "cyan" | "purple" | "muted";
}) {
  const color =
    accent === "purple"
      ? "text-violet-ink"
      : accent === "muted"
        ? "text-ink"
        : "text-accent";
  return (
    <div className="border-b border-line-soft py-3">
      <dt className="ss-label text-ink-subtle">{label}</dt>
      <dd className={`mt-1 text-[16px] font-bold ${color}`}>
        <span className="flex items-center gap-2">
          {icon}
          <span className="min-w-0 break-words">
            {valueLabel ? (
              <>
                <span aria-hidden="true">{value}</span>
                <span className="sr-only">{valueLabel}</span>
              </>
            ) : (
              value
            )}
          </span>
        </span>
        {hint && (
          <span className="mt-1 block text-[13px] font-normal leading-normal text-ink-muted">
            {hint}
          </span>
        )}
      </dd>
    </div>
  );
}
