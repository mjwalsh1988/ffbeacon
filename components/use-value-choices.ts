"use client";

/**
 * The source and format the value menus show, shared by the header popover and
 * the phone drawer.
 *
 * A choice can be saved without loading the page (inside a league, or when a
 * shared link already shows it). The server's slugs are then out of date, and a
 * toggle forgets its own state when its panel closes, so the choice is held
 * here until the next full load.
 */

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { FormatOption } from "@/components/format-toggle";
import type { SourceOption } from "@/components/source-toggle";

type Saved = { format: string | null; source: string | null };

let held: Saved = { format: null, source: null };
const listeners = new Set<(saved: Saved) => void>();

function keep(change: Partial<Saved>) {
  held = { ...held, ...change };
  listeners.forEach((listener) => listener(held));
}

const keepFormat = (slug: string) => keep({ format: slug });
const keepSource = (slug: string) => keep({ source: slug });

export function useValueChoices({
  formats,
  initialFormatSlug,
  sources,
  initialSourceSlug,
  supportedFormatSlugs,
}: {
  formats: FormatOption[];
  initialFormatSlug: string | null;
  sources: SourceOption[];
  initialSourceSlug: string | null;
  supportedFormatSlugs: string[] | null;
}) {
  const [saved, setSaved] = useState<Saved>(held);
  useEffect(() => {
    setSaved(held);
    listeners.add(setSaved);
    return () => void listeners.delete(setSaved);
  }, []);

  const savedFormatSlug = saved.format ?? initialFormatSlug;
  const savedSourceSlug = saved.source ?? initialSourceSlug;

  // The address wins over the saved choice, as it does on the page
  // (lib/preferences.ts), and the header layout cannot see the address.
  const searchParams = useSearchParams();
  const urlFormat = searchParams.get("format");
  const urlSource = searchParams.get("source");
  const formatSlug = formats.some((f) => f.slug === urlFormat) ? urlFormat : savedFormatSlug;
  const sourceSlug = sources.some((s) => s.slug === urlSource) ? urlSource : savedSourceSlug;
  const sourceFormats =
    sourceSlug === initialSourceSlug
      ? supportedFormatSlugs
      : (sources.find((s) => s.slug === sourceSlug)?.supported_format_slugs ?? null);

  return {
    savedFormatSlug,
    savedSourceSlug,
    formatSlug,
    sourceSlug,
    sourceFormats,
    keepFormat,
    keepSource,
  };
}
