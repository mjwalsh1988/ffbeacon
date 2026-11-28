import { formatEastern } from "@/lib/datetime";
import {
  SUSPENSION_REASON_MAX_CHARS,
  type AccountEntry,
} from "@/lib/account-tracking/store";
import { DISTINCT_LEAGUES_STORED_MAX } from "@/lib/account-tracking/suspicion";
import { ROW_CLASS, countLabel, methodLabel } from "./labels";
import { StackedCell } from "./stacked-cell";
import { StackedTable } from "./stacked-table";
import { SuspensionForm } from "./suspension-form";

const COLUMNS = ["Account", "Sign-up", "Activity", "Last sign-in", "Suspicion", "League access"];

const line = "block text-xs text-ink-muted";

/**
 * One page of accounts. A real table from the md breakpoint up and a stack of
 * labeled cards below it (see ./labels.ts).
 */
export function AccountsTable({
  entries,
  caption,
}: {
  entries: AccountEntry[];
  caption: string;
}) {
  return (
    <StackedTable
      caption={caption}
      regionLabel="Accounts table, scrollable on a wide layout"
      columns={COLUMNS}
    >
      {entries.map(({ record, email, suspicion }) => {
        const accountName = email ?? `account ${record.user_id}`;
        const suspended = record.suspended_at !== null;
        const leagues =
          record.distinct_leagues >= DISTINCT_LEAGUES_STORED_MAX
            ? `${DISTINCT_LEAGUES_STORED_MAX} or more leagues`
            : countLabel(record.distinct_leagues, "league", "leagues");
        return (
          <tr key={record.user_id} role="row" className={ROW_CLASS}>
            <StackedCell label="Account" rowHeader>
              <span className="block break-all font-medium text-ink">
                {email ?? "No email address on file"}
              </span>
              <span className={line}>
                {record.email_domain
                  ? record.email_disposable
                    ? `Domain ${record.email_domain}, on the disposable mail list`
                    : `Domain ${record.email_domain}`
                  : "No email domain recorded"}
              </span>
              <span className="block break-all font-mono text-xs text-ink-subtle">
                Account id {record.user_id}
              </span>
            </StackedCell>

            <StackedCell label="Sign-up">
              <span className="block">{formatEastern(record.signup_at)}</span>
              <span className={line}>Method: {methodLabel(record.signup_method)}</span>
              <span className={line}>
                {record.signup_country ? `Country ${record.signup_country}` : "No country recorded"}
                {record.signup_network_number
                  ? `, network number ${record.signup_network_number}`
                  : ""}
              </span>
              {record.seconds_to_submit !== null && (
                <span className={line}>
                  Form sent after {countLabel(record.seconds_to_submit, "second", "seconds")}
                </span>
              )}
            </StackedCell>

            <StackedCell label="Activity">
              <span className="block">
                {countLabel(record.league_views_total, "league page", "league pages")}
              </span>
              <span className={line}>
                {record.league_views_first_day} in the first day, across {leagues}
              </span>
              <span className={line}>
                Turned away by a cap {countLabel(record.cap_refusals, "time", "times")}
              </span>
              <span className={line}>
                {record.last_league_view_at
                  ? `Last league page ${formatEastern(record.last_league_view_at)}`
                  : "No league page opened since tracking began"}
              </span>
            </StackedCell>

            <StackedCell label="Last sign-in">
              {record.last_login_at ? (
                <>
                  <span className="block">{formatEastern(record.last_login_at)}</span>
                  <span className={line}>
                    {record.last_login_method
                      ? `Method: ${methodLabel(record.last_login_method)}`
                      : "Method not recorded"}
                    {record.last_login_country ? `, country ${record.last_login_country}` : ""}
                  </span>
                </>
              ) : (
                <span className="block text-ink-muted">No sign-in recorded</span>
              )}
              <span className={line}>
                {countLabel(record.login_count, "sign-in", "sign-ins")} counted since tracking began
              </span>
            </StackedCell>

            <StackedCell label="Suspicion">
              {suspicion.reasons.length === 0 ? (
                <span className="block text-ink-muted">Nothing unusual</span>
              ) : (
                <>
                  <span className="block font-medium">Score {suspicion.score}</span>
                  <ul role="list" className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
                    {suspicion.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </>
              )}
            </StackedCell>

            <StackedCell label="League access">
              {suspended ? (
                <>
                  <span className="block font-medium text-signal-danger">
                    Suspended {formatEastern(record.suspended_at)}
                  </span>
                  <span className="block break-words text-xs text-ink-muted">
                    {record.suspended_reason
                      ? `Reason: ${record.suspended_reason}`
                      : "No reason recorded"}
                  </span>
                </>
              ) : (
                <span className="block text-ink-muted">Open</span>
              )}
              <div className="mt-2">
                <SuspensionForm
                  userId={record.user_id}
                  accountName={accountName}
                  suspended={suspended}
                  reasonMaxChars={SUSPENSION_REASON_MAX_CHARS}
                />
              </div>
            </StackedCell>
          </tr>
        );
      })}
    </StackedTable>
  );
}
