import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  SleeperUsernameForm,
  type SleeperUsernameFormProps,
} from "./sleeper-username-form";

function render(props: Partial<SleeperUsernameFormProps> = {}) {
  return renderToStaticMarkup(
    <SleeperUsernameForm
      idPrefix="t"
      value="sleeperfan"
      onChange={vi.fn()}
      onSubmit={vi.fn()}
      pending={false}
      error={null}
      {...props}
    />,
  );
}

const button = (html: string) => /<button[^>]*>.*<\/button>/.exec(html)![0];

describe("SleeperUsernameForm", () => {
  it("labels the username box and every optional control", () => {
    const html = render({
      season: { value: "2026", options: ["2026"], onChange: vi.fn() },
    });
    expect(html).toContain('<label for="t-username" class="ss-field-label">Sleeper username</label>');
    expect(html).toContain('id="t-username"');
    expect(html).toContain('<label for="t-season" class="ss-field-label">Season</label>');
    expect(html).toContain('id="t-season"');
    // This form only looks up. It never carries a way to save.
    expect(html).not.toContain("checkbox");
    expect(html).not.toMatch(/save/i);
  });

  it("leaves out the season when not asked for", () => {
    const html = render();
    expect(html).not.toContain("<select");
    expect(html).not.toContain("checkbox");
    expect(html).toContain("sm:grid-cols-[1fr_auto]");
  });

  it("ties an error to the box only when there is one", () => {
    expect(render()).not.toContain("aria-");
    const html = render({ error: "No such user." });
    expect(html).toContain('aria-describedby="t-connect-error"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('id="t-connect-error" role="alert"');
  });

  it("holds the button while pending, busy or empty", () => {
    expect(button(render())).not.toContain("disabled");
    expect(button(render({ pending: true }))).toContain('aria-disabled="true"');
    expect(button(render({ pending: true }))).toContain("Finding");
    expect(button(render({ busy: true }))).toContain('aria-disabled="true"');
    expect(button(render({ busy: true }))).toContain("Find my leagues");
    expect(button(render({ value: "   " }))).toContain(' disabled=""');
  });

  it("never uses the native disabled attribute while busy, so focus is kept", () => {
    for (const props of [{ pending: true }, { busy: true }, { busy: true, value: "" }]) {
      expect(button(render(props))).not.toContain(' disabled=""');
    }
  });
});
