/**
 * A very small interactive renderer for the builder characterization suite.
 *
 * The repo has no DOM test library (no jsdom, no testing library), only
 * renderToStaticMarkup, which cannot press a button. This expands an element
 * tree by calling each component itself, with React's hooks swapped for the
 * ones below, so state survives from one press to the next. It adds no
 * dependency. It does not model focus, portals or event bubbling.
 *
 * A test file using it must declare, at its top level:
 *
 *   vi.mock("react", async (importOriginal) =>
 *     (await import("./league-builder-harness")).reactMock(await importOriginal()));
 *   vi.mock("next/link", async () =>
 *     (await import("./league-builder-harness")).linkMock());
 *   vi.mock("@/components/side-panel", async () =>
 *     (await import("./league-builder-harness")).sidePanelMock());
 *
 * This file must not import "react" at runtime, because it builds the mock.
 */

import type { ReactElement, ReactNode } from "react";

export type TestNode = {
  tag: string;
  props: Record<string, unknown>;
  children: (TestNode | string)[];
};

type Instance = { type: unknown; slots: unknown[] };

let current: { instance: Instance; path: string; index: number } | null = null;
let pendingEffects: (() => void)[] = [];

function slot(): { slots: unknown[]; index: number; path: string } {
  if (!current) throw new Error("A hook ran outside the test renderer.");
  return { slots: current.instance.slots, index: current.index++, path: current.path };
}

function useState(initial: unknown) {
  const { slots, index } = slot();
  if (!(index in slots)) {
    slots[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
  }
  const set = (next: unknown) => {
    slots[index] =
      typeof next === "function" ? (next as (v: unknown) => unknown)(slots[index]) : next;
  };
  return [slots[index], set];
}

function useReducer(reducer: (s: unknown, a: unknown) => unknown, arg: unknown) {
  const [state, set] = useState(arg);
  return [state, (action: unknown) => (set as (v: unknown) => void)((s: unknown) => reducer(s, action))];
}

function useRef(initial: unknown) {
  const { slots, index } = slot();
  if (!(index in slots)) slots[index] = { current: initial };
  return slots[index];
}

function useId() {
  const { index, path } = slot();
  return `id-${path}-${index}`;
}

function useEffect(effect: () => unknown, deps?: unknown[]) {
  const { slots, index } = slot();
  const before = slots[index] as unknown[] | undefined;
  const changed =
    !before || !deps || deps.length !== before.length || deps.some((d, i) => !Object.is(d, before[i]));
  slots[index] = deps ?? [];
  if (changed) pendingEffects.push(() => void effect());
}

const hooks = {
  useState,
  useReducer,
  useRef,
  useId,
  useEffect,
  useLayoutEffect: useEffect,
  useMemo: (make: () => unknown) => make(),
  useCallback: (fn: unknown) => fn,
  useDeferredValue: (value: unknown) => value,
  useContext: (context: { _currentValue: unknown }) => context._currentValue,
};

export function reactMock(actual: object) {
  const real = (actual as { default?: object }).default ?? actual;
  return { ...actual, ...hooks, default: { ...real, ...hooks } };
}

export function linkMock() {
  return {
    default: ({ children, ...props }: { children?: ReactNode }) => <a {...props}>{children}</a>,
  };
}

export function sidePanelMock() {
  return {
    SidePanel: ({
      open,
      onClose,
      title,
      subtitle,
      children,
    }: {
      open: boolean;
      onClose: () => void;
      title: string;
      subtitle?: string;
      children: ReactNode;
    }) =>
      open ? (
        <div role="dialog" aria-label={title} data-subtitle={subtitle}>
          <button type="button" aria-label="Close panel" onClick={onClose} />
          {children}
        </div>
      ) : null,
  };
}

export function renderInteractive(element: ReactElement) {
  const instances = new Map<string, Instance>();
  let root: TestNode = { tag: "root", props: {}, children: [] };
  let seen = new Set<string>();

  function expand(node: unknown, path: string): (TestNode | string)[] {
    if (node === null || node === undefined || typeof node === "boolean") return [];
    if (typeof node === "string" || typeof node === "number") return [String(node)];
    if (Array.isArray(node)) {
      return node.flatMap((child, i) => {
        const key = (child as { key?: string | null } | null)?.key;
        return expand(child, `${path}.${key ?? i}`);
      });
    }
    const { type, props } = node as { type: unknown; props: Record<string, unknown> };
    if (typeof type === "string") {
      return [{ tag: type, props, children: expand(props.children, `${path}/${type}`) }];
    }
    if (typeof type === "symbol") return expand(props.children, `${path}/f`);
    return component(type, props, path);
  }

  function component(
    type: unknown,
    props: Record<string, unknown>,
    path: string,
  ): (TestNode | string)[] {
    const wrapped = type as { type?: unknown; render?: (p: unknown, r: null) => unknown };
    if (typeof type !== "function") {
      if (wrapped.render) return expand(wrapped.render(props, null), `${path}/r`);
      return component(wrapped.type, props, path);
    }
    const here = `${path}/${type.name}`;
    let instance = instances.get(here);
    if (!instance || instance.type !== type) {
      instance = { type, slots: [] };
      instances.set(here, instance);
    }
    seen.add(here);
    const outer = current;
    current = { instance, path: here, index: 0 };
    let output: unknown;
    try {
      output = (type as (p: unknown) => unknown)(props);
    } finally {
      current = outer;
    }
    return expand(output, here);
  }

  function render() {
    seen = new Set();
    pendingEffects = [];
    root = { tag: "root", props: {}, children: expand(element, "0") };
    // A component that left the tree loses its state, as it would in React.
    for (const key of [...instances.keys()]) if (!seen.has(key)) instances.delete(key);
  }

  function flush() {
    render();
    for (let i = 0; i < 10 && pendingEffects.length > 0; i++) {
      for (const run of pendingEffects) run();
      render();
    }
  }

  function all(match: (node: TestNode) => boolean, within: TestNode = root): TestNode[] {
    const found: TestNode[] = [];
    const walk = (node: TestNode) => {
      if (match(node)) found.push(node);
      for (const child of node.children) if (typeof child !== "string") walk(child);
    };
    walk(within);
    return found;
  }

  function one(match: (node: TestNode) => boolean, what: string, within?: TestNode): TestNode {
    const found = all(match, within);
    if (found.length !== 1) throw new Error(`Expected one ${what}, found ${found.length}.`);
    return found[0];
  }

  function fire(node: TestNode, handler: "onClick" | "onChange", event?: unknown) {
    if (node.props.disabled) throw new Error(`Cannot use a disabled ${node.tag}.`);
    (node.props[handler] as (e?: unknown) => void)(event);
    flush();
  }

  flush();

  return {
    all,
    one,
    get root() {
      return root;
    },
    click: (node: TestNode) => fire(node, "onClick"),
    change: (node: TestNode, value: string) => fire(node, "onChange", { target: { value } }),
  };
}

/** Every text node under `node`, hidden ones included. */
export function textOf(node: TestNode | string): string {
  return typeof node === "string" ? node : node.children.map(textOf).join("");
}

function spoken(node: TestNode | string): string {
  if (typeof node === "string") return node;
  if (node.props["aria-hidden"] === "true" || node.props["aria-hidden"] === true) return "";
  if (typeof node.props["aria-label"] === "string") return node.props["aria-label"] as string;
  return node.children.map(spoken).join("");
}

/** aria-label when there is one, otherwise the text that is not aria-hidden. */
export function nameOf(node: TestNode): string {
  return spoken(node).trim();
}
