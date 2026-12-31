"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { PositionChip } from "@/components/position-chip";
import { formatEasternDate } from "@/lib/datetime";
import type { AnyResult, ArticleResult, PlayerResult, ToolResult } from "@/components/site-search-types";

function resultKey(r: AnyResult): string {
  switch (r.kind) {
    case "player":
      return `player:${r.slug}`;
    case "article":
      return `article:${r.slug}`;
    case "tool":
      return `tool:${r.tool.href}`;
  }
}

/** The listbox of search results. Loaded on demand by SiteSearch. */
export function SearchResultList({
  listboxId,
  players,
  articles,
  tools,
  activeIdx,
  setActiveIdx,
  go,
}: {
  listboxId: string;
  players: PlayerResult[];
  articles: ArticleResult[];
  tools: ToolResult[];
  activeIdx: number;
  setActiveIdx: (index: number) => void;
  go: (result: AnyResult) => void;
}) {
  // Same order as the flat list SiteSearch walks with the arrow keys.
  const playersEnd = players.length;
  const articlesEnd = playersEnd + articles.length;
  const optionId = (i: number) => `${listboxId}-opt-${i}`;

  return (
    <ul id={listboxId} role="listbox" aria-label="Search results">
      {/* Players */}
      {players.length > 0 && (
        <SectionHeading id={`${listboxId}-players`}>
          Players
        </SectionHeading>
      )}
      {players.map((p, i) => (
        <PlayerOption
          key={resultKey(p)}
          id={optionId(i)}
          result={p}
          active={i === activeIdx}
          onHover={() => setActiveIdx(i)}
          onNavigate={() => go(p)}
          describedBy={`${listboxId}-players`}
        />
      ))}

      {/* Articles */}
      {articles.length > 0 && (
        <SectionHeading id={`${listboxId}-articles`}>
          Articles
        </SectionHeading>
      )}
      {articles.map((a, i) => {
        const idx = playersEnd + i;
        return (
          <ArticleOption
            key={resultKey(a)}
            id={optionId(idx)}
            result={a}
            active={idx === activeIdx}
            onHover={() => setActiveIdx(idx)}
            onNavigate={() => go(a)}
            describedBy={`${listboxId}-articles`}
          />
        );
      })}

      {/* Tools */}
      {tools.length > 0 && (
        <SectionHeading id={`${listboxId}-tools`}>
          Tools
        </SectionHeading>
      )}
      {tools.map((t, i) => {
        const idx = articlesEnd + i;
        return (
          <ToolOption
            key={resultKey(t)}
            id={optionId(idx)}
            result={t}
            active={idx === activeIdx}
            onHover={() => setActiveIdx(idx)}
            onNavigate={() => go(t)}
            describedBy={`${listboxId}-tools`}
          />
        );
      })}
    </ul>
  );
}

/* ---------- presentational option rows ---------- */

function SectionHeading({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <li
      id={id}
      role="presentation"
      className="ss-label px-4 pb-1 pt-3 font-semibold text-accent"
    >
      {children}
    </li>
  );
}

/** Shared wrapper for a selectable option. The <Link> carries the href so
 * middle-click and open-in-new-tab work, but a plain left click navigates
 * through onNavigate (router.push) instead of the Link's own click handler.
 *
 * Two subtleties, both learned the hard way, drive this:
 *  1. We preventDefault on the click so the Link does NOT also navigate. Firing
 *     both the Link's navigation and router.push sends two navigations to the
 *     same href; on same-segment routes (player to player, article to article)
 *     Next.js drops one and the user is stranded on the current page.
 *  2. We navigate via router.push (owned by the always-mounted SiteSearch), not
 *     the Link, because onNavigate also closes the dialog, which unmounts this
 *     Link. Next.js aborts a Link's in-flight navigation when it unmounts, so a
 *     Link-driven navigation would be canceled by the close.
 * Modified / non-primary clicks fall through untouched so the browser can open
 * the href in a new tab. */
function OptionRow({
  id,
  active,
  href,
  describedBy,
  onHover,
  onNavigate,
  children,
}: {
  id: string;
  active: boolean;
  href: string;
  describedBy: string;
  onHover: () => void;
  onNavigate: () => void;
  children: React.ReactNode;
}) {
  return (
    <li id={id} role="option" aria-selected={active} aria-describedby={describedBy}>
      <Link
        href={href}
        tabIndex={-1}
        onMouseEnter={onHover}
        onClick={(e) => {
          // Let modified / non-primary clicks open a new tab and keep the dialog
          // open.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
            return;
          }
          e.preventDefault();
          onNavigate();
        }}
        className={`flex min-h-11 items-center gap-3 px-4 py-3 transition-colors ${
          active ? "ss-option-active" : ""
        }`}
      >
        {children}
      </Link>
    </li>
  );
}

function PlayerOption({
  id,
  result,
  active,
  onHover,
  onNavigate,
  describedBy,
}: {
  id: string;
  result: PlayerResult;
  active: boolean;
  onHover: () => void;
  onNavigate: () => void;
  describedBy: string;
}) {
  const hasDetail = Boolean(result.position || result.team);
  return (
    <OptionRow
      id={id}
      active={active}
      href={`/players/${result.slug}`}
      describedBy={describedBy}
      onHover={onHover}
      onNavigate={onNavigate}
    >
      <PlayerHeadshot
        sleeperId={result.sleeperId}
        name=""
        size={32}
        className="shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">
          {result.name}
        </span>
        {hasDetail && (
          <span className="flex items-center gap-1.5 truncate text-xs text-ink-subtle">
            <PositionChip position={result.position} />
            {result.position && result.team ? <span className="sr-only">, </span> : null}
            {result.team && <span className="truncate">{result.team}</span>}
          </span>
        )}
      </span>
      <ArrowRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-ink-subtle"
      />
    </OptionRow>
  );
}

function ArticleOption({
  id,
  result,
  active,
  onHover,
  onNavigate,
  describedBy,
}: {
  id: string;
  result: ArticleResult;
  active: boolean;
  onHover: () => void;
  onNavigate: () => void;
  describedBy: string;
}) {
  const meta = [
    result.articleType.replace(/_/g, " "),
    result.publishedAt ? formatEasternDate(result.publishedAt) : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <OptionRow
      id={id}
      active={active}
      href={`/brief/${result.slug}`}
      describedBy={describedBy}
      onHover={onHover}
      onNavigate={onNavigate}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">
          {result.title}
        </span>
        <span className="block truncate text-xs capitalize text-ink-subtle">
          {meta}
        </span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-ink-subtle"
      />
    </OptionRow>
  );
}

function ToolOption({
  id,
  result,
  active,
  onHover,
  onNavigate,
  describedBy,
}: {
  id: string;
  result: ToolResult;
  active: boolean;
  onHover: () => void;
  onNavigate: () => void;
  describedBy: string;
}) {
  return (
    <OptionRow
      id={id}
      active={active}
      href={result.tool.href}
      describedBy={describedBy}
      onHover={onHover}
      onNavigate={onNavigate}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">
          {result.tool.label}
        </span>
        <span className="block truncate text-xs text-ink-subtle">
          {result.tool.description}
        </span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-ink-subtle"
      />
    </OptionRow>
  );
}
