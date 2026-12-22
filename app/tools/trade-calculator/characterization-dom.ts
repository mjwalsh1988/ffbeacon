/**
 * A small in-memory DOM, just enough for react-dom/client to mount and drive a
 * component under vitest's node environment (the repo has no jsdom). Import it
 * FIRST in a test file: it installs the globals as a side effect, and
 * react-dom reads them when it is first loaded.
 *
 * It is not a browser. No layout, no CSS, no tab order, and "visibility" and
 * "hidden" do not stop focus or clicks.
 */

type Listener = (event: FakeEvent) => void;

export class FakeEvent {
  target: FakeNode | null = null;
  currentTarget: FakeNode | null = null;
  defaultPrevented = false;
  stopped = false;
  cancelable = true;
  timeStamp = Date.now();
  constructor(
    public type: string,
    init: Record<string, unknown> = {},
    public bubbles = true,
  ) {
    Object.assign(this, init);
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this.stopped = true;
  }
}

export class FakeNode {
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  listeners: { type: string; fn: Listener; capture: boolean }[] = [];
  constructor(
    public nodeType: number,
    public nodeName: string,
    public ownerDocument: FakeDocument | null,
  ) {}
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling(): FakeNode | null {
    const all = this.parentNode?.childNodes;
    return all ? (all[all.indexOf(this) + 1] ?? null) : null;
  }
  appendChild(child: FakeNode) {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child: FakeNode, before: FakeNode | null) {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : -1;
    child.parentNode = this;
    if (at < 0) this.childNodes.push(child);
    else this.childNodes.splice(at, 0, child);
    return child;
  }
  removeChild(child: FakeNode) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1);
    child.parentNode = null;
    return child;
  }
  contains(other: FakeNode | null): boolean {
    for (let n = other; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(value: string) {
    for (const c of [...this.childNodes]) this.removeChild(c);
    if (value !== "" && value != null) this.appendChild(new FakeText(String(value), this.ownerDocument));
  }
  addEventListener(type: string, fn: Listener, options?: boolean | { capture?: boolean }) {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    this.listeners.push({ type, fn, capture });
  }
  removeEventListener(type: string, fn: Listener) {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn);
  }
  dispatchEvent(event: FakeEvent) {
    event.target = this;
    const path: FakeNode[] = [this];
    while (path[path.length - 1]!.parentNode) path.push(path[path.length - 1]!.parentNode!);
    const run = (node: FakeNode, capture: boolean) => {
      event.currentTarget = node;
      for (const l of [...node.listeners]) {
        if (l.type === event.type && l.capture === capture) l.fn.call(node, event);
      }
    };
    for (const node of [...path].reverse()) if (!event.stopped) run(node, true);
    for (const node of event.bubbles ? path : [this]) if (!event.stopped) run(node, false);
    return !event.defaultPrevented;
  }
}

export class FakeText extends FakeNode {
  constructor(
    public data: string,
    doc: FakeDocument | null,
    type = 3,
  ) {
    super(type, type === 3 ? "#text" : "#comment", doc);
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get textContent() {
    return this.nodeType === 3 ? this.data : "";
  }
  set textContent(v: string) {
    this.data = v;
  }
}

export class FakeElement extends FakeNode {
  attributes = new Map<string, string>();
  style: Record<string, unknown> = {
    setProperty(this: Record<string, unknown>, k: string, v: string) {
      this[k] = v;
    },
  };
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(tag: string, doc: FakeDocument) {
    super(1, tag.toUpperCase(), doc);
  }
  get tagName() {
    return this.nodeName;
  }
  get localName() {
    return this.nodeName.toLowerCase();
  }
  get children() {
    return this.childNodes.filter((c): c is FakeElement => c instanceof FakeElement);
  }
  setAttribute(name: string, value: unknown) {
    this.attributes.set(name.toLowerCase(), String(value));
  }
  setAttributeNS(_ns: string, name: string, value: unknown) {
    this.setAttribute(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name.toLowerCase()) ?? null;
  }
  hasAttribute(name: string) {
    return this.attributes.has(name.toLowerCase());
  }
  getAttributeNames() {
    return [...this.attributes.keys()];
  }
  removeAttribute(name: string) {
    this.attributes.delete(name.toLowerCase());
  }
  get id() {
    return this.getAttribute("id") ?? "";
  }
  get disabled() {
    return this.hasAttribute("disabled");
  }
  set disabled(v: boolean) {
    if (v) this.setAttribute("disabled", "");
    else this.removeAttribute("disabled");
  }
  /** Every descendant element, in document order. */
  all(): FakeElement[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  matches(selector: string): boolean {
    const tag = /^[a-z0-9]+/i.exec(selector)?.[0];
    if (tag && tag.toUpperCase() !== this.nodeName) return false;
    for (const [, name, value] of selector.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)) {
      const own =
        this.getAttribute(name!) ?? (this as unknown as Record<string, unknown>)[name!] ?? null;
      if (own === null || (value !== undefined && String(own) !== value)) return false;
    }
    return !selector.includes(":checked") || (this as unknown as { checked?: boolean }).checked === true;
  }
  querySelectorAll(selector: string) {
    return this.all().filter((el) => el.matches(selector));
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  focus() {
    const doc = this.ownerDocument!;
    const previous = doc.activeElement;
    if (previous === this) return;
    doc.activeElement = this;
    if (previous !== doc.body) {
      previous.dispatchEvent(new FakeEvent("focusout", { relatedTarget: this }));
    }
    this.dispatchEvent(new FakeEvent("focusin", { relatedTarget: previous }));
  }
  blur() {
    const doc = this.ownerDocument!;
    if (doc.activeElement !== this) return;
    doc.activeElement = doc.body;
    this.dispatchEvent(new FakeEvent("focusout", { relatedTarget: null }));
  }
  select() {
    (this as unknown as { selected: boolean }).selected = true;
  }
}

/** value and checked live on the prototype because React's change tracker looks there. */
export class FakeInput extends FakeElement {
  private current: string | null = null;
  private on: boolean | null = null;
  selected = false;
  get type() {
    return this.getAttribute("type") ?? "text";
  }
  set type(v: string) {
    this.setAttribute("type", v);
  }
  get name() {
    return this.getAttribute("name") ?? "";
  }
  set name(v: string) {
    this.setAttribute("name", v);
  }
  get value() {
    return this.current ?? this.getAttribute("value") ?? "";
  }
  set value(v: string) {
    this.current = String(v);
  }
  get checked() {
    return this.on ?? this.hasAttribute("checked");
  }
  set checked(v: boolean) {
    this.on = Boolean(v);
  }
  get defaultValue() {
    return this.getAttribute("value") ?? "";
  }
  set defaultValue(v: string) {
    this.setAttribute("value", v);
  }
  get defaultChecked() {
    return this.hasAttribute("checked");
  }
  set defaultChecked(v: boolean) {
    if (v) this.setAttribute("checked", "");
    else this.removeAttribute("checked");
  }
}

export class FakeDocument extends FakeNode {
  documentElement: FakeElement;
  body: FakeElement;
  activeElement: FakeElement;
  defaultView: unknown = null;
  oninput = null;
  constructor() {
    super(9, "#document", null);
    this.documentElement = new FakeElement("html", this);
    this.body = new FakeElement("body", this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }
  createElement(tag: string): FakeElement {
    return /^(input|textarea)$/i.test(tag) ? new FakeInput(tag, this) : new FakeElement(tag, this);
  }
  createElementNS(ns: string, tag: string) {
    const el = this.createElement(tag);
    el.namespaceURI = ns;
    return el;
  }
  createTextNode(data: string) {
    return new FakeText(data, this);
  }
  createComment(data: string) {
    return new FakeText(data, this, 8);
  }
  querySelectorAll(selector: string) {
    return this.documentElement.querySelectorAll(selector);
  }
  getElementById(id: string) {
    return this.documentElement.all().find((el) => el.id === id) ?? null;
  }
}

export const fakeDocument = new FakeDocument();
export const fakeWindow = {
  document: fakeDocument,
  location: { hash: "", protocol: "http:", href: "http://localhost/" },
  navigator: { userAgent: "node" } as Record<string, unknown>,
  HTMLElement: FakeElement,
  HTMLIFrameElement: class {},
  addEventListener() {},
  removeEventListener() {},
};
fakeDocument.defaultView = fakeWindow;

for (const [name, value] of Object.entries({
  window: fakeWindow,
  document: fakeDocument,
  navigator: fakeWindow.navigator,
  Node: FakeNode,
  HTMLElement: FakeElement,
  requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
  IS_REACT_ACT_ENVIRONMENT: true,
})) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}
