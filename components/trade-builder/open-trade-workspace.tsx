"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Download } from "lucide-react";
import type { SignalCheckWorkspace } from "@/app/tools/trade-calculator/signal-check-workspace";
import { SleeperImportPanel } from "@/app/tools/trade-calculator/sleeper-import-panel";
import { useStepScroll } from "@/lib/use-step-scroll";
import { OpenTradeBuilder } from "./open-trade-builder";

type Mode = "build" | "import";

/**
 * The tool area of the trade calculator with the shared builder in it: the
 * builder and the Sleeper import, one on screen at a time. It behaves exactly
 * as SignalCheckWorkspace does, which it replaces when cockpit.oneBuilder is on.
 *
 * The builder stays mounted while the import is showing (hidden, not
 * unmounted), so a half-built trade survives a trip to Sleeper and back.
 */
export function OpenTradeWorkspace({
  formats,
  minLength,
  initialFormatSlug,
  initialFormatFromHeader,
  showImport,
  signedIn,
  initialUsername,
  reviewOffer,
}: ComponentProps<typeof SignalCheckWorkspace>) {
  const [mode, setMode] = useState<Mode>("build");
  // The import panel costs a server round trip for the league list, so it is
  // only built once someone asks for it. After that it stays mounted.
  const [importMounted, setImportMounted] = useState(false);
  const [notice, setNotice] = useState("");

  // Both directions of the swap open something the reader has not seen in this
  // state, so both read from the top. "top" moves no focus, because the effect
  // below already places it.
  useStepScroll(mode, "top");

  const importButtonRef = useRef<HTMLButtonElement>(null);
  const importRegionRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<Mode | null>(null);

  // /tools/trade-calculator#sleeper-import is linked from the Sleeper leagues
  // page, and the panel is not on the page at load time for that hash to find.
  // Honor the intent instead: open the import.
  useEffect(() => {
    if (!showImport) return;
    if (window.location.hash !== "#sleeper-import") return;
    setImportMounted(true);
    setMode("import");
    pendingFocus.current = "import";
  }, [showImport]);

  // Focus follows the swap. The target may not exist yet on the commit that
  // requested it, so hold the request until the element is really there.
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null || target !== mode) return;
    const el = target === "import" ? importRegionRef.current : importButtonRef.current;
    if (!el) return;
    pendingFocus.current = null;
    // preventScroll because the swap has just put the page back at the top.
    el.focus({ preventScroll: true });
  }, [mode, importMounted]);

  function openImport() {
    setImportMounted(true);
    setMode("import");
    pendingFocus.current = "import";
    setNotice("Sleeper import open. The trade builder is hidden until you go back.");
  }

  function backToBuilder() {
    setMode("build");
    pendingFocus.current = "build";
    setNotice("Back to the trade builder. Your trade is as you left it.");
  }

  const importButton = showImport ? (
    <button
      ref={importButtonRef}
      type="button"
      onClick={openImport}
      className="ss-btn ss-btn-outline"
    >
      <Download aria-hidden="true" className="h-4 w-4 shrink-0" />
      Import a trade from Sleeper
    </button>
  ) : null;

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {notice}
      </p>

      <div hidden={mode !== "build"}>
        <OpenTradeBuilder
          formats={formats}
          minLength={minLength}
          initialFormatSlug={initialFormatSlug}
          initialFormatFromHeader={initialFormatFromHeader}
          toolbarLeading={importButton}
          signedIn={signedIn}
          reviewOffer={reviewOffer}
        />
      </div>

      {importMounted && (
        <div
          ref={importRegionRef}
          tabIndex={-1}
          hidden={mode !== "import"}
          className="scroll-mt-24 outline-none"
        >
          <SleeperImportPanel
            signedIn={signedIn}
            initialUsername={initialUsername}
            onBack={backToBuilder}
            reviewOffer={reviewOffer}
          />
        </div>
      )}
    </>
  );
}
