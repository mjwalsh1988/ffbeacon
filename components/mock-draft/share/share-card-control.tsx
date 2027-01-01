"use client";

import { useId, useState } from "react";
import { CopyImageButton } from "@/components/copy-image-button";
import { CopyLinkButton } from "@/components/copy-link-button";
import { roomApi } from "@/lib/mock-draft/room-api";
import type { MyShare } from "@/lib/mock-draft/server/share-card";

/**
 * "Share your draft" on the results page, for a member with a team (design spec 2,
 * part A7): the pictures, and the switch that makes the team's card public.
 *
 * The switch and the name are never disabled, so focus stays where it was. One status
 * line says how each change went.
 */

const NAME_LENGTH = 30;
const FAILED = "That did not save. Try again.";
const UNKNOWN = "We could not confirm that change. Reload this page to see the current setting.";
const BAD_NAME = "That name cannot be used. Pick another.";

export interface ShareCardControlProps {
  code: string;
  /** The team's name, or "Team 4". Never the account's name. */
  defaultName: string;
  /** Null while the card is off. "failed" when the setting could not be read. */
  initial: MyShare | null | "failed";
  /** The private picture, which only people in the room can open. */
  imageHref: string;
  imageDescription: string;
  /** The team has a grade, so the card shows one. */
  graded?: boolean;
  /** The team has projected points, so the card shows them. */
  projected?: boolean;
}

export function ShareCardControl({
  code,
  defaultName,
  initial,
  imageHref,
  imageDescription,
  graded = true,
  projected = true,
}: ShareCardControlProps) {
  const id = useId();
  const saved = initial === "failed" ? null : initial;
  const [share, setShare] = useState<MyShare | null>(saved);
  const [name, setName] = useState(saved?.shownName ?? [...defaultName].slice(0, NAME_LENGTH).join("").trim());
  /** What is being saved now. A switch shows where it is going. */
  const [saving, setSaving] = useState<"on" | "off" | "name" | null>(null);
  const [status, setStatus] = useState("");
  const [nameRefused, setNameRefused] = useState(false);

  const save = async (what: "on" | "off" | "name") => {
    if (saving) return;
    const sent = name;
    setSaving(what);
    setNameRefused(false);
    // Cleared first, so the same message twice is announced twice.
    setStatus("");
    const api = roomApi(code);
    const result =
      what === "off" ? await api.post<null>("/share/off") : await api.post<MyShare>("/share", { name: sent });
    setSaving(null);
    if (!result.ok) {
      const badName = result.code === "name_not_allowed" || result.code === "name_needed";
      setNameRefused(badName);
      setStatus(
        badName
          ? BAD_NAME
          : result.code === "no_answer"
            ? UNKNOWN
            : result.code === "rate_limited"
              ? result.message
              : FAILED,
      );
      return;
    }
    setShare(result.data);
    const kept = result.data?.shownName;
    // Anything typed while this was saving stays.
    if (kept !== undefined) setName((now) => (now === sent ? kept : now));
    setStatus(
      what === "on"
        ? "Public card is on. Anyone with the link can open it."
        : what === "off"
          ? "Public card is off. The old link no longer works."
          : "Name saved.",
    );
  };

  const on = saving === "on" || (saving !== "off" && share !== null);
  const renamed = share !== null && name !== share.shownName;
  const saveName = () => {
    if (renamed) void save("name");
  };
  const publicPicture = share && `/api/og/draft-card/${share.token}`;
  const buttons = "mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start";

  return (
    <section aria-labelledby={`${id}-title`} className="ss-section">
      <h2 id={`${id}-title`} className="ss-display text-[32px] text-ink">
        Share your draft
      </h2>
      <p className="mt-2 text-[15px] leading-normal text-ink-muted">
        Copy a picture of your draft. This works with public sharing off.
      </p>
      {/* No link as a fallback: only people who may open the room can open these. */}
      <div className={buttons}>
        <CopyImageButton
          imageHref={imageHref}
          description={imageDescription}
          ariaLabel="Copy image: your draft card, as a picture on the clipboard"
          linkFallback={false}
        />
        <CopyImageButton
          imageHref={`${imageHref}&size=story`}
          description={imageDescription}
          label="Copy tall image"
          ariaLabel="Copy tall image: your draft card in phone shape, as a picture on the clipboard"
          linkFallback={false}
        />
      </div>

      {initial === "failed" ? (
        <p className="mt-6 border-t border-line-soft pt-6 text-ink-muted">
          Your public card setting did not load. Reload this page to change it.
        </p>
      ) : (
        <div className="mt-6 max-w-3xl space-y-4 border-t border-line-soft pt-6">
          <div className="flex min-h-11 flex-wrap items-center gap-3">
            <button
              id={`${id}-switch`}
              type="button"
              role="switch"
              aria-checked={on}
              aria-describedby={`${id}-about`}
              // Not `disabled`, which would drop focus while it saves.
              aria-disabled={saving !== null}
              onClick={() => void save(share ? "off" : "on")}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center border border-line before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-[''] ${
                on ? "bg-violet" : "bg-ground"
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 transform ${on ? "translate-x-6 bg-on-violet" : "translate-x-1 bg-ink"}`}
              />
            </button>
            <label htmlFor={`${id}-switch`} className="inline-flex min-h-11 items-center text-lg font-bold text-ink">
              Public draft card
            </label>
          </div>
          <p id={`${id}-about`} className="text-[15px] text-ink-muted">
            {`Makes a page anyone can open with the link, with no account. It shows the name below, your ${
              graded ? "grade, place, " : ""
            }${
              projected ? "projected points, " : ""
            }awards, steals and players, how each pick compared with the player's rank, and the draft's size, format and date. It does not show this room's name or anyone else in it.`}
          </p>
          {share && (
            <p className="text-[15px] text-ink-muted">
              Turning this off ends the link. Pictures people already saved or posted stay where they are.
            </p>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 sm:max-w-sm">
              <label htmlFor={`${id}-name`} className="ss-field-label">
                Name on the card
              </label>
              <input
                id={`${id}-name`}
                type="text"
                value={name}
                maxLength={NAME_LENGTH}
                autoComplete="off"
                aria-invalid={nameRefused || undefined}
                aria-describedby={nameRefused ? `${id}-help ${id}-status` : `${id}-help`}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameRefused) {
                    setNameRefused(false);
                    setStatus("");
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") saveName();
                }}
                className="ss-field w-full"
              />
            </div>
            {/* Drawn for as long as the card is on, so focus is not lost when a
                save leaves nothing to save. */}
            {share && (
              <button
                type="button"
                onClick={saveName}
                aria-disabled={saving !== null || !renamed}
                className="ss-btn ss-btn-outline"
              >
                {saving === "name" ? "Saving" : "Save name"}
              </button>
            )}
          </div>
          <p id={`${id}-help`} className="text-sm text-ink-muted">
            People with the link see this name.
          </p>

          <p id={`${id}-status`} role="status" className="min-h-6 font-bold text-ink">
            {status}
          </p>

          {share && publicPicture && (
            <div className={buttons}>
              {/* A full load, not a client side step: the card's address must stay out of
                  the history that analytics on this page watches. */}
              <a href={`/draft-card/${share.token}`} className="ss-btn ss-btn-violet">
                Open your card
              </a>
              <CopyLinkButton
                href={`/draft-card/${share.token}`}
                noun="Card link"
                label="Copy link"
                ariaLabel="Copy link: the web address of your public draft card"
              />
              <CopyImageButton
                imageHref={publicPicture}
                description={imageDescription}
                ariaLabel="Copy image: your public draft card, with the name saved here"
                prewarm={false}
              />
              <CopyImageButton
                imageHref={`${publicPicture}/story`}
                description={imageDescription}
                label="Copy tall image"
                ariaLabel="Copy tall image: your public draft card in phone shape, with the name saved here"
                prewarm={false}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
