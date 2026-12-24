/**
 * Test support: what react-dom reads off a native select, added to the shared
 * in-memory DOM. Import it before react-dom/client.
 */

import { FakeElement } from "@/app/tools/trade-calculator/characterization-dom";

const typed = new WeakMap<object, string>();

Object.defineProperties(FakeElement.prototype, {
  options: {
    configurable: true,
    get(this: FakeElement) {
      return this.all().filter((el) => el.tagName === "OPTION");
    },
  },
  value: {
    configurable: true,
    get(this: FakeElement) {
      return typed.get(this) ?? this.getAttribute("value") ?? "";
    },
    set(this: FakeElement, value: string) {
      typed.set(this, String(value));
    },
  },
});
