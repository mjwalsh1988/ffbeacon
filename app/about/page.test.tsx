/** The tool count in the masthead follows the mock draft switch. */
import { isValidElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/mock-draft/listed", () => ({ isMockDraftListed: async () => h.on }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/membership/ad-state", () => ({ loadMembershipCost: async () => null }));
vi.mock("@/lib/page-og", () => ({ pageShareMetadata: () => ({}) }));
// The page leaves its other counts out when they cannot be read.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    throw new Error("down");
  },
}));

const { default: AboutPage } = await import("./page");
const { TOOLS_NAV } = await import("@/lib/site");

type Stat = { label: string; value: string };

/** The stats the masthead is handed, found in the tree before it is drawn. */
function statsIn(node: ReactNode): Stat[] | null {
  if (Array.isArray(node)) return node.map(statsIn).find(Boolean) ?? null;
  if (!isValidElement<{ children?: ReactNode; stats?: Stat[] }>(node)) return null;
  return node.props.stats ?? statsIn(node.props.children);
}

it.each([false, true])("counts the mock draft only while it is on (%s)", async (on) => {
  h.on = on;
  const tools = statsIn(await AboutPage())?.find((stat) => stat.label === "Free tools");
  expect(tools?.value).toBe(String(TOOLS_NAV.length - (on ? 0 : 1)));
});
