import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultMockDraftSettings } from "@/lib/mock-draft/settings-rules";
import { MockDraftSettingsManager } from "./mock-draft-settings-manager";

vi.mock("./actions", () => ({ saveMockDraftSettings: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

const render = (enabled: boolean, blockedWords: string[]) => {
  const settings = defaultMockDraftSettings();
  settings.feature.enabled = enabled;
  settings.blockedWords = blockedWords;
  return renderToStaticMarkup(<MockDraftSettingsManager initialSettings={settings} lastUpdated={null} />);
};

describe("the empty blocked words warning", () => {
  it("shows while mock drafts are on with no words", () => {
    expect(render(true, [])).toMatch(/<p role="alert"[^>]*>No words are blocked\./);
  });

  it("is not there with a word, or while mock drafts are off", () => {
    expect(render(true, ["darn"])).not.toContain("No words are blocked");
    expect(render(false, [])).not.toContain("No words are blocked");
  });
});

it("links to every section, and each link has a heading to land on", () => {
  const html = render(false, []);
  const targets = [...html.matchAll(/<a href="#([^"]+)"/g)].map((match) => match[1]);
  expect(targets).toHaveLength(7);
  for (const id of targets) expect(html).toContain(`<h2 id="${id}" tabindex="-1"`);
});
