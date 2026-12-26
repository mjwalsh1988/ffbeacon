"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  BOARD_SCOPES,
  MAX_BOARD_NAME_LENGTH,
  scopeDescription,
  scopeLabel,
  type BoardScope,
} from "@/lib/ranking-boards";
import { positionNoun } from "@/lib/site";
import { GetPlusLink } from "@/components/membership/get-plus-link";
import { createBoard } from "./actions";

/** The option text spells a position out ("Linebackers (LB)") because a
 * screen reader reads an option's text and nothing else. */
function scopeOptionLabel(value: BoardScope): string {
  if (value === "overall") return "Overall (every offensive position)";
  if (value === "defense") return "All defensive players";
  const noun = positionNoun(value, "plural");
  return `${noun[0].toUpperCase()}${noun.slice(1)} (${scopeLabel(value)})`;
}

/**
 * Create a new ranking board, then navigate straight into its editor. The
 * write goes through the `createBoard` server action, which re-derives the
 * caller from the request-scoped session client and holds the account to its
 * board limit.
 */
export function CreateBoardForm() {
  const router = useRouter();
  const nameId = useId();
  const scopeId = useId();
  const [name, setName] = useState("");
  const [scope, setScope] = useState<BoardScope>("overall");
  const [includesDefenders, setIncludesDefenders] = useState(false);
  const idpId = useId();
  const [error, setError] = useState<string | null>(null);
  const [plusOffer, setPlusOffer] = useState(false);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = name.trim();
    if (cleaned.length === 0) {
      setError("Give your board a name.");
      return;
    }
    setError(null);
    setPlusOffer(false);
    startTransition(async () => {
      const result = await createBoard(cleaned, scope, scope === "overall" && includesDefenders);
      if (!result.ok) {
        setError(result.error);
        setPlusOffer(Boolean(result.plusOffer));
        return;
      }
      router.push(`/my-beacon/rankings/${result.boardId}`);
    });
  };

  return (
    <form
      onSubmit={submit}
      aria-labelledby="create-board-heading"
      className="ss-form-box"
    >
      <h3 id="create-board-heading" className="text-xl font-bold text-ink">
        Start a new board
      </h3>
      <p className="mt-1 text-sm text-ink-muted">
        Name it, pick what it covers, then add and order players.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label htmlFor={nameId} className="ss-field-label">
            Board name
          </label>
          <input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={MAX_BOARD_NAME_LENGTH}
            placeholder="My dynasty SF board"
            autoComplete="off"
            className="ss-field"
          />
        </div>
        <div>
          <label htmlFor={scopeId} className="ss-field-label">
            Covers
          </label>
          <select
            id={scopeId}
            value={scope}
            onChange={(event) => setScope(event.target.value as BoardScope)}
            aria-describedby={`${scopeId}-desc`}
            className="ss-field sm:w-56"
          >
            {BOARD_SCOPES.map((value) => (
              <option key={value} value={value}>
                {scopeOptionLabel(value)}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="ss-btn ss-btn-violet"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          {pending ? "Creating..." : "Create board"}
        </button>
      </div>
      <p id={`${scopeId}-desc`} className="mt-2 text-sm text-ink-subtle">
        {scopeDescription(scope, scope === "overall" && includesDefenders)}
      </p>
      {scope === "overall" && (
        <label
          htmlFor={idpId}
          className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink"
        >
          <input
            id={idpId}
            type="checkbox"
            checked={includesDefenders}
            onChange={(event) => setIncludesDefenders(event.target.checked)}
            className="h-5 w-5 shrink-0 accent-violet"
          />
          Include defensive players (IDP)
        </label>
      )}
      <div aria-live="polite" className="min-h-[1.25rem]">
        {error && (
          <p role="alert" className="mt-2 text-sm text-signal-danger">
            {error}
          </p>
        )}
      </div>
      {plusOffer && <GetPlusLink className="mt-3" />}
    </form>
  );
}
