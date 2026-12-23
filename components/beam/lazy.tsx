"use client";

/**
 * The Ask BEAM launcher, behind a dynamic import.
 *
 * The header imports this file and never the launcher itself, so that with the
 * feature switched off the browser downloads none of BEAM's client code. Not
 * rendering a statically imported launcher is not enough, and neither is
 * next/dynamic from a server component: both leave the code in the layout
 * chunk. A dynamic import() in a client module makes an async chunk that is
 * fetched only when the launcher renders. See components/bookmarks/lazy.tsx.
 *
 * SSR stays on, so the button is still in the served HTML.
 */

import dynamic from "next/dynamic";

export const BeamLauncherLazy = dynamic(() =>
  import("./beam-launcher").then((mod) => mod.BeamLauncher),
);
