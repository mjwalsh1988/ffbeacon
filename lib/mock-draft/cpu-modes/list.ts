/**
 * The one list of computer team modes. To add a mode, write its file in this folder
 * and add it here. Nothing else in the app changes. A test can stand in for this file
 * to register a mode of its own (new-mode.test.tsx).
 */

import { balanced } from "./balanced";
import { competitor } from "./competitor";
import { rebuilder } from "./rebuilder";
import type { CpuMode } from "./types";

/** In the order they are shown. */
export const CPU_MODES: readonly CpuMode[] = [competitor, balanced, rebuilder];
