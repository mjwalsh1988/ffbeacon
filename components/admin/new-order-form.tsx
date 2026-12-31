"use client";

/**
 * A complimentary order for a customer: paid and queued the moment it is created.
 * The league must already have been opened in League Pulse, because nothing here
 * syncs one.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import {
  createComplimentaryOrderAction,
  loadLeagueTeamsAction,
  searchCustomersAction,
  type CustomerMatch,
  type LeagueTeams,
} from "@/app/admin/orders/actions";
import { RosterSelect } from "@/components/league-lineups/roster-select";
import { formatMoney } from "@/lib/commerce/constants";
import { answerOr } from "@/lib/lost-connection";
import { ADMIN_BUTTON, ADMIN_FIELD, ADMIN_LABEL, ADMIN_PRIMARY } from "./order-action";

type ProductChoice = { slug: string; name: string; family: string; price_cents: number };

const SEARCH_LOST = {
  ok: false as const,
  error: "The search could not be completed. Try again.",
};
const TEAMS_LOST = { ok: false as const, error: "The teams could not be loaded. Try again." };
const CREATE_LOST = {
  ok: false as const,
  error:
    "The answer did not arrive, so the order may or may not have been created. What you typed is still here. Check the order list in a new tab before you try again.",
};

export function NewOrderForm({ products }: { products: ProductChoice[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<CustomerMatch[] | null>(null);
  const [searchError, setSearchError] = useState("");
  const [userId, setUserId] = useState("");
  const [slug, setSlug] = useState(products[0]?.slug ?? "");
  const [leagueId, setLeagueId] = useState("");
  const [league, setLeague] = useState<Extract<LeagueTeams, { ok: true }> | null>(null);
  const [leagueError, setLeagueError] = useState("");
  const [rosterId, setRosterId] = useState<number | null>(null);
  const [customerNote, setCustomerNote] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  /** The choices a "made a moment ago" refusal was about. */
  const [duplicateOf, setDuplicateOf] = useState("");
  const choices = `${userId}|${slug}|${leagueId.trim()}|${rosterId}`;
  // "Create a second order anyway" leaves when pressed, so a failure takes focus.
  const errorText = useRef<HTMLParagraphElement>(null);
  const focusError = useRef(false);
  useEffect(() => {
    if (!error || !focusError.current) return;
    focusError.current = false;
    errorText.current?.focus();
  }, [error]);

  const find = () => {
    // Cleared first, so the same answer twice is announced twice.
    setMatches(null);
    setSearchError("");
    setUserId("");
    startTransition(async () => {
      const result = await answerOr(() => searchCustomersAction(query), SEARCH_LOST);
      if (result.ok) setMatches(result.matches);
      else setSearchError(result.error);
    });
  };

  const loadTeams = () => {
    setLeagueError("");
    startTransition(async () => {
      const result = await answerOr(
        () => loadLeagueTeamsAction(leagueId.trim(), userId),
        TEAMS_LOST,
      );
      if (result.ok) {
        setLeague(result);
        setRosterId(result.matchedRosterId ?? result.teams[0]?.sleeperRosterId ?? null);
      } else {
        setLeague(null);
        setRosterId(null);
        setLeagueError(result.error);
      }
    });
  };

  const create = (confirmDuplicate: boolean) => {
    focusError.current = confirmDuplicate;
    setError("");
    setDuplicateOf("");
    startTransition(async () => {
      const result = await answerOr(
        () =>
          createComplimentaryOrderAction({
            userId,
            productSlug: slug,
            sleeperLeagueId: leagueId.trim(),
            rosterId,
            customerNote,
            internalNote,
            confirmDuplicate,
          }),
        CREATE_LOST,
      );
      if (result.ok) router.push(`/admin/orders/${result.orderId}` as Route);
      else {
        setError(result.error);
        if ("duplicate" in result && result.duplicate) setDuplicateOf(choices);
      }
    });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    create(false);
  };

  return (
    <form onSubmit={submit} className="mt-6 max-w-2xl space-y-6">
      <fieldset className="min-w-0">
        <legend className="text-sm font-bold text-ink">Customer</legend>
        <label htmlFor="customer-email" className={`${ADMIN_LABEL} mt-2`}>
          Customer email
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="customer-email"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={`${ADMIN_FIELD} mt-0 min-h-11 min-w-0 flex-1`}
          />
          <button type="button" onClick={find} disabled={pending || query.trim().length < 2} className={ADMIN_BUTTON}>
            Find
          </button>
        </div>
        <div role="status" className="mt-2">
          {matches?.length === 0 && (
            <p className="text-sm text-ink-muted">No account has an email containing that.</p>
          )}
          {searchError && (
            <p className="text-sm font-medium text-signal-danger">{searchError}</p>
          )}
        </div>
        {matches && matches.length > 0 && (
          <div role="radiogroup" aria-label="Matching accounts" className="mt-1 grid gap-2">
            {matches.map((match) => (
              <label
                key={match.userId}
                className="flex min-h-11 cursor-pointer items-center gap-3"
              >
                <input
                  type="radio"
                  name="customer"
                  value={match.userId}
                  checked={userId === match.userId}
                  onChange={() => setUserId(match.userId)}
                  className="h-4 w-4 shrink-0 accent-accent"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{match.displayName}</span>
                  <span className="block break-all text-xs text-ink-muted">{match.email}</span>
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div>
        <label htmlFor="new-order-product" className={ADMIN_LABEL}>
          Product
        </label>
        <select
          id="new-order-product"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          className={`${ADMIN_FIELD} min-h-11`}
        >
          {products.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.name}, {formatMoney(p.price_cents)}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="new-order-league" className={ADMIN_LABEL}>
          Sleeper league id
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="new-order-league"
            type="text"
            inputMode="numeric"
            value={leagueId}
            onChange={(event) => setLeagueId(event.target.value)}
            className={`${ADMIN_FIELD} mt-0 min-h-11 min-w-0 flex-1 font-mono`}
          />
          <button type="button" onClick={loadTeams} disabled={pending || !leagueId.trim()} className={ADMIN_BUTTON}>
            Load teams
          </button>
        </div>
        <p role={leagueError ? "alert" : "status"} className="mt-1 text-sm text-ink-muted">
          {leagueError || (league ? `${league.leagueName}: ${league.teams.length} teams` : "")}
        </p>
      </div>

      {league && rosterId != null && (
        <div>
          <RosterSelect
            id="new-order-team"
            rosterId={rosterId}
            teams={league.teams}
            onChange={setRosterId}
            visibleLabel
          />
        </div>
      )}

      <div>
        <label htmlFor="new-order-customer-note" className={ADMIN_LABEL}>
          Note to the customer, optional
        </label>
        <textarea
          id="new-order-customer-note"
          rows={3}
          maxLength={1000}
          value={customerNote}
          onChange={(event) => setCustomerNote(event.target.value)}
          className={ADMIN_FIELD}
        />
      </div>

      <div>
        <label htmlFor="new-order-internal-note" className={ADMIN_LABEL}>
          Internal note, optional
        </label>
        <textarea
          id="new-order-internal-note"
          rows={3}
          maxLength={5000}
          value={internalNote}
          onChange={(event) => setInternalNote(event.target.value)}
          className={ADMIN_FIELD}
        />
      </div>

      {error && (
        <p ref={errorText} tabIndex={-1} role="alert" className="text-sm font-medium text-signal-danger">
          {error}
        </p>
      )}
      {duplicateOf === choices && (
        <button
          type="button"
          onClick={() => create(true)}
          disabled={pending}
          className={`${ADMIN_BUTTON} w-full sm:w-auto`}
        >
          Create a second order anyway
        </button>
      )}
      <button
        type="submit"
        disabled={pending || !userId || rosterId == null}
        className={`${ADMIN_PRIMARY} w-full sm:w-auto`}
      >
        {pending ? "Working..." : "Create the complimentary order"}
      </button>
    </form>
  );
}
