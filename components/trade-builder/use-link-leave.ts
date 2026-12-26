import { useEffect, type RefObject } from "react";

/**
 * While `pending`, counts a click on a link that leaves the page in this tab as
 * a departure. The old page stays mounted until the next one is ready, so
 * unmounting comes too late to stop a redirect that answers in between.
 */
export function useLinkLeave(pending: boolean, departures: RefObject<number>) {
  useEffect(() => {
    if (!pending) return;
    function onClick(event: MouseEvent) {
      // A modified or middle click opens somewhere else.
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      let node = event.target as Element | null;
      while (node && node.nodeName !== "A") node = node.parentNode as Element | null;
      if (!node) return;
      const href = node.getAttribute("href");
      const target = node.getAttribute("target");
      if (!href || href.startsWith("#") || node.hasAttribute("download")) return;
      if (target && target !== "_self") return;
      departures.current += 1;
    }
    // Capture, so it is counted even when the link stops the event.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pending, departures]);
}
