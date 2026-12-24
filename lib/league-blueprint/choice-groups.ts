/**
 * A member's saved choices in words, one group per kind. The panel draws these
 * with a remove button each; a team review order keeps the words for the admin.
 * Pure and safe in the browser.
 */

import { positionHeading } from "@/lib/site";
import type { ChoiceChange, GamePlanChoices } from "./choices";
import type { ChoiceOptions } from "./choices-store";

export type ChoiceItem = {
  /** Unique across every list. */
  key: string;
  label: string;
  /** The Remove button's whole name: "Remove Justin Jefferson from players I will not trade". */
  removeName: string;
  change: ChoiceChange;
  /** Said once it is saved: "Justin Jefferson removed." */
  said: string;
};

export type ChoiceGroup = { key: string; title: string; items: ChoiceItem[] };

/** Pure: the saved choices as named, removable items. */
export function currentGroups(
  { choices, passes }: { choices: GamePlanChoices; passes: number },
  options: ChoiceOptions,
  leftoverNames: Record<string, string>,
  rosterId: number,
): ChoiceGroup[] {
  const players = new Map(options.players.map((p) => [p.id, p]));
  const picks = new Map(options.picks.map((p) => [p.key, p.label]));
  const teams = new Map(options.teams.map((t) => [t.rosterId, t.label]));
  const nameOf = (id: string) =>
    players.get(id)?.label ?? (leftoverNames[id] ? `${leftoverNames[id]}, not on a team now` : "A player no longer listed");
  // A saved player who has since changed hands says so, or the list reads wrong.
  const keptName = (id: string) => {
    const p = players.get(id);
    return p && p.rosterId !== rosterId ? `${p.label}, not on your team now` : nameOf(id);
  };
  const unwantedName = (id: string) =>
    players.get(id)?.rosterId === rosterId ? `${nameOf(id)}, on your team now` : nameOf(id);
  const pickName = (key: string) => {
    const [, season, round] = key.split(":");
    return picks.get(key) ?? `${season} R${round}, no longer yours`;
  };

  const item = (list: Extract<ChoiceChange, { list: unknown }>["list"], id: string, label: string, title: string) => ({
    key: `${list}-${id}`,
    label,
    removeName: `Remove ${label} from ${title}`,
    change: { kind: "remove" as const, list, id },
    said: `${label} removed.`,
  });

  return [
    {
      key: "never-trade",
      title: "Players I will not trade",
      items: [
        ...choices.neverTradePlayerIds.map((id) => item("never-trade-player", id, keptName(id), "players I will not trade")),
        ...choices.neverTradePickKeys.map((k) => item("never-trade-pick", k, pickName(k), "players I will not trade")),
      ],
    },
    {
      key: "never-target",
      title: "Players I do not want",
      items: choices.neverTargetPlayerIds.map((id) => item("never-target", id, unwantedName(id), "players I do not want")),
    },
    {
      key: "never-with",
      title: "Teams I will not trade with",
      items: choices.neverTradeWithRosterIds.map((id) =>
        item("never-trade-with", String(id), teams.get(id) ?? `Team ${id}`, "teams I will not trade with"),
      ),
    },
    {
      key: "direction",
      title: "My direction",
      items: choices.direction
        ? [
            {
              key: "direction",
              label: choices.direction === "compete" ? "I am competing" : "I am rebuilding",
              removeName: "Remove my direction and use FF Beacon's read",
              change: { kind: "direction", direction: null },
              said: "Using FF Beacon's read.",
            },
          ]
        : [],
    },
    {
      key: "positions",
      title: "Positions I want",
      items: choices.wantPositions.map((p) => item("want-position", p, positionHeading(p, "plural"), "positions I want")),
    },
    {
      key: "passes",
      title: "Trade ideas I passed on",
      items:
        passes > 0
          ? [
              {
                key: "passes",
                label: `${passes} hidden for two weeks from the day you passed`,
                removeName: `Remove ${passes === 1 ? "the pass" : `all ${passes} passes`} and show ${passes === 1 ? "that trade idea" : "those trade ideas"} again`,
                change: { kind: "restore-passes" },
                said: "Your passes are cleared.",
              },
            ]
          : [],
    },
  ];
}
