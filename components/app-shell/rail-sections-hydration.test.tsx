// The fake DOM goes first: react-dom reads the globals when it loads.
import {
  fakeDocument,
  type FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBreadcrumbLabel } from "./breadcrumb-label";
import { useRailSections, visibleRailSections } from "./rail-sections";
import { useHydrated } from "./use-hydrated";

// What the providers hold is set from effects, which never run in a server
// render. Standing in for the context is how a reader is given state that was
// registered before it rendered. Null leaves the real context in charge.
const store = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useContext: (context: Parameters<typeof actual.useContext>[0]) =>
      store.value ?? actual.useContext(context),
  };
});

const registered = {
  extra: [{ id: "league", label: "My League" }],
  openId: "league",
  active: { sectionId: "league", childId: null },
  declined: true,
  register: () => {},
  decline: () => {},
  clear: () => {},
} as unknown as Parameters<typeof visibleRailSections>[0];

function Probe() {
  return <p>{String(useHydrated())}</p>;
}

function RailReader() {
  const { extra } = useRailSections();
  return (
    <ul>
      {extra.map((section) => (
        <li key={section.id}>{section.label}</li>
      ))}
    </ul>
  );
}

function CrumbReader() {
  const { label } = useBreadcrumbLabel();
  return <p>{label ?? "humanized slug"}</p>;
}

/** Server markup as fake DOM nodes: plain tags, text and React's comments. */
function parseInto(container: FakeElement, markup: string) {
  let parent = container;
  for (const [token] of markup.matchAll(/<!--.*?-->|<[^>]+>|[^<]+/g)) {
    if (token.startsWith("<!--")) {
      parent.appendChild(fakeDocument.createComment(token.slice(4, -3)));
    } else if (token.startsWith("</")) {
      parent = parent.parentNode as FakeElement;
    } else if (token.startsWith("<")) {
      const element = fakeDocument.createElement(/^<([\w-]+)/.exec(token)![1]!);
      parent.appendChild(element);
      if (!token.endsWith("/>")) parent = element;
    } else {
      parent.appendChild(fakeDocument.createTextNode(token));
    }
  }
}

async function hydrate(markup: string, element: ReactElement) {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const recoverable = vi.fn();
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  parseInto(container, markup);
  const root = await act(async () =>
    hydrateRoot(container as unknown as Element, element, {
      onRecoverableError: recoverable,
    }),
  );
  const text = container.textContent;
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return { text, errors: [...consoleError.mock.calls, ...recoverable.mock.calls] };
}

afterEach(() => {
  store.value = null;
  vi.restoreAllMocks();
});

describe("rail registrations during hydration", () => {
  it("is not hydrated in a server render", () => {
    expect(renderToStaticMarkup(<Probe />)).toBe("<p>false</p>");
  });

  it("shows what the server showed until the reader of it has hydrated", () => {
    const before = visibleRailSections(registered, false);
    expect(before.extra).toEqual([]);
    expect(before.openId).toBeNull();
    expect(before.active).toBeNull();
    expect(before.declined).toBe(false);
    expect(before.register).toBe(registered.register);
  });

  it("shows the registrations afterwards", () => {
    expect(visibleRailSections(registered, true)).toBe(registered);
  });
});

describe.each([
  {
    hook: "useRailSections",
    state: registered,
    element: <RailReader />,
    value: "My League",
  },
  {
    hook: "useBreadcrumbLabel",
    state: { label: "Ja'Marr Chase", setLabel: () => {} },
    element: <CrumbReader />,
    value: "Marr Chase",
  },
])("$hook with state registered before the reader hydrates", ({ state, element, value }) => {
  it("keeps it out of the server render, then shows it with no hydration error", async () => {
    store.value = state;
    const markup = renderToString(element);
    expect(markup).not.toContain(value);

    const { text, errors } = await hydrate(markup, element);
    expect(errors).toEqual([]);
    expect(text).toContain(value);
  });
});
