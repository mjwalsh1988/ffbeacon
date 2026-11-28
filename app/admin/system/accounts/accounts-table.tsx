import type { ReactNode } from "react";
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Eye,
  Globe,
  KeyRound,
  Layers,
  LogIn,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Sunrise,
  Timer,
  XOctagon,
  type LucideIcon,
} from "lucide-react";
import { formatEastern } from "@/lib/datetime";
import {
  SUSPENSION_REASON_MAX_CHARS,
  type AccountEntry,
} from "@/lib/account-tracking/store";
import { DISTINCT_LEAGUES_STORED_MAX } from "@/lib/account-tracking/suspicion";
import { methodLabel } from "./labels";
import { SuspensionForm } from "./suspension-form";

/**
 * One page of accounts, as cards.
 *
 * This was a six column table of sentences, and it read like one. Each account
 * is now a card that can be judged at a glance: who it is, one colored verdict,
 * a row of plain numbers, and the reasons as chips. Dates and the suspension
 * control sit under that, out of the way until wanted.
 *
 * FOR A SCREEN READER each card is an article named by its email (an h3, so
 * heading navigation steps account to account), the verdict is real text, and
 * each number is a definition list pair: the label is read, then the number.
 * Every icon is decorative and hidden; nothing is carried by an icon or a
 * color alone.
 */

/** The score from which an account is worth opening. See suspicion.ts for the weights. */
const HIGH_SCORE = 4;

const chip =
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium";
const quietChip = `${chip} border-line bg-base/60 text-ink-muted`;

function Verdict({ score, suspended }: { score: number; suspended: boolean }) {
  if (suspended) {
    return (
      <span className={`${chip} border-signal-danger/50 bg-signal-danger/10 text-signal-danger`}>
        <Ban aria-hidden="true" className="h-3.5 w-3.5" />
        Suspended
      </span>
    );
  }
  if (score >= HIGH_SCORE) {
    return (
      <span className={`${chip} border-signal-danger/50 bg-signal-danger/10 text-signal-danger`}>
        <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5" />
        {`Suspicious, score ${score}`}
      </span>
    );
  }
  if (score > 0) {
    return (
      <span className={`${chip} border-signal-warning/50 bg-signal-warning/10 text-signal-warning`}>
        <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
        {`Watch, score ${score}`}
      </span>
    );
  }
  return (
    <span className={`${chip} border-signal-success/40 bg-signal-success/10 text-signal-success`}>
      <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
      Clear
    </span>
  );
}

function methodIcon(method: string | null | undefined): LucideIcon {
  if (method === "password") return KeyRound;
  if (method === "magic_link") return Mail;
  return LogIn;
}

/** One number with its label. `alert` tints a figure that is itself a warning sign. */
function Stat({
  icon: Icon,
  label,
  value,
  alert = false,
}: {
  icon: LucideIcon;
  label: string;
  /** A number, or words when there is nothing to count (never a zero that means "unknown"). */
  value: string;
  alert?: boolean;
}) {
  return (
    <div className="rounded-card border border-line bg-base/50 px-3 py-2">
      <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
        <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        {label}
      </dt>
      <dd
        className={
          /^[0-9]/.test(value)
            ? `mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                alert ? "text-signal-danger" : "text-ink"
              }`
            : // Words, when there is nothing to count: quieter than a figure.
              "mt-1.5 text-xs text-ink-muted"
        }
      >
        {value}
      </dd>
    </div>
  );
}

function When({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">{label}</dt>
      <dd className="text-xs text-ink-muted">{children}</dd>
    </div>
  );
}

export function AccountsTable({
  entries,
  caption,
}: {
  entries: AccountEntry[];
  caption: string;
}) {
  return (
    <ul role="list" aria-label={caption} className="space-y-3">
      {entries.map(({ record, email, suspicion }) => {
        const accountName = email ?? `account ${record.user_id}`;
        const suspended = record.suspended_at !== null;
        const titleId = `account-${record.user_id}`;
        const MethodIcon = methodIcon(record.signup_method);
        const leagues =
          record.distinct_leagues >= DISTINCT_LEAGUES_STORED_MAX
            ? `${DISTINCT_LEAGUES_STORED_MAX}+`
            : String(record.distinct_leagues);
        const flagged = suspended || suspicion.score >= HIGH_SCORE;

        return (
          <li key={record.user_id}>
            <article
              aria-labelledby={titleId}
              className={`rounded-modal border bg-surface p-4 sm:p-5 ${
                flagged ? "border-signal-danger/40" : "border-line"
              }`}
            >
              {/* Who, and the verdict. */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 id={titleId} className="break-all text-base font-semibold text-ink">
                    {email ?? "No email address on file"}
                  </h3>
                  <ul role="list" className="mt-2 flex flex-wrap gap-1.5">
                    <li className={quietChip}>
                      <MethodIcon aria-hidden="true" className="h-3.5 w-3.5" />
                      {methodLabel(record.signup_method)}
                    </li>
                    <li className={quietChip}>
                      <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                      {record.signup_country ?? "Country not recorded"}
                    </li>
                    {record.email_disposable ? (
                      <li
                        className={`${chip} border-signal-danger/50 bg-signal-danger/10 text-signal-danger`}
                      >
                        <Mail aria-hidden="true" className="h-3.5 w-3.5" />
                        Disposable email
                      </li>
                    ) : null}
                  </ul>
                </div>
                <Verdict score={suspicion.score} suspended={suspended} />
              </div>

              {/* The numbers. */}
              <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat icon={Eye} label="League pages" value={String(record.league_views_total)} />
                <Stat icon={Sunrise} label="First day" value={String(record.league_views_first_day)} />
                <Stat icon={Layers} label="Leagues" value={leagues} />
                <Stat
                  icon={XOctagon}
                  label="Cap refusals"
                  value={String(record.cap_refusals)}
                  alert={record.cap_refusals > 0}
                />
                <Stat icon={LogIn} label="Sign-ins" value={String(record.login_count)} />
                <Stat
                  icon={Timer}
                  label="Seconds to sign up"
                  value={record.seconds_to_submit === null ? "Not recorded" : String(record.seconds_to_submit)}
                />
              </dl>

              {/* Why it is flagged, when it is. */}
              {suspicion.reasons.length > 0 ? (
                <div className="mt-3">
                  <h4 className="sr-only">Reasons</h4>
                  <ul role="list" className="flex flex-wrap gap-1.5">
                    {suspicion.reasons.map((reason) => (
                      <li
                        key={reason}
                        className={`${chip} border-signal-warning/40 bg-signal-warning/10 text-signal-warning`}
                      >
                        <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                        {reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {/* When. */}
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line/60 pt-3 sm:grid-cols-3">
                <When label="Signed up">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarPlus aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {formatEastern(record.signup_at)}
                  </span>
                </When>
                <When label="Last sign-in">
                  {record.last_login_at
                    ? `${formatEastern(record.last_login_at)}${
                        record.last_login_method ? `, ${methodLabel(record.last_login_method)}` : ""
                      }`
                    : "None recorded"}
                </When>
                <When label="Last league page">
                  {record.last_league_view_at
                    ? formatEastern(record.last_league_view_at)
                    : "None since tracking began"}
                </When>
              </dl>

              {/* Everything else, and the one action, behind a disclosure. */}
              <details className="group mt-3">
                <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-card px-1 text-sm font-medium text-brand-cyan hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan">
                  {suspended ? "Details and lift suspension" : "Details and suspend"}
                  <span className="sr-only">{` for ${accountName}`}</span>
                </summary>
                <div className="mt-2 grid gap-4 rounded-card border border-line bg-base/40 p-3 sm:grid-cols-2">
                  <dl className="space-y-2">
                    <When label="Email domain">{record.email_domain ?? "Not recorded"}</When>
                    <When label="Network number">
                      {record.signup_network_number === null
                        ? "Not recorded"
                        : String(record.signup_network_number)}
                    </When>
                    <When label="Account id">
                      <span className="break-all font-mono">{record.user_id}</span>
                    </When>
                    {suspended ? (
                      <When label="Suspended">
                        {`${formatEastern(record.suspended_at)}. ${
                          record.suspended_reason
                            ? `Reason: ${record.suspended_reason}`
                            : "No reason recorded."
                        }`}
                      </When>
                    ) : null}
                  </dl>
                  <SuspensionForm
                    userId={record.user_id}
                    accountName={accountName}
                    suspended={suspended}
                    reasonMaxChars={SUSPENSION_REASON_MAX_CHARS}
                  />
                </div>
              </details>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
