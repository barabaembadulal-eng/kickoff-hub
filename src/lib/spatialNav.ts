export type NavDirection = "up" | "down" | "left" | "right";

export interface NavRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface SpatialCandidate<T> {
  item: T;
  rect: NavRect;
}

/**
 * Pure geometric 2D spatial focus finder (console-style cone + perpendicular weighting).
 * Guarantees intuitive D-Pad / Left Stick movement across grids, rows, sidebars, and modals.
 */
export function findBestSpatialTarget<T>(
  currentRect: NavRect,
  candidates: Array<SpatialCandidate<T>>,
  direction: NavDirection
): T | null {
  const cx = currentRect.left + currentRect.width / 2;
  const cy = currentRect.top + currentRect.height / 2;

  let bestItem: T | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const cand of candidates) {
    const r = cand.rect;
    if (r.width <= 0 || r.height <= 0) continue;
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;
    let overlapsPerp = false;

    if (direction === "right") {
      if (dx <= 4) continue;
      primary = dx;
      secondary = Math.abs(dy);
      overlapsPerp = r.bottom > currentRect.top + 2 && r.top < currentRect.bottom - 2;
    } else if (direction === "left") {
      if (dx >= -4) continue;
      primary = -dx;
      secondary = Math.abs(dy);
      overlapsPerp = r.bottom > currentRect.top + 2 && r.top < currentRect.bottom - 2;
    } else if (direction === "down") {
      if (dy <= 4) continue;
      primary = dy;
      secondary = Math.abs(dx);
      overlapsPerp = r.right > currentRect.left + 2 && r.left < currentRect.right - 2;
    } else {
      if (dy >= -4) continue;
      primary = -dy;
      secondary = Math.abs(dx);
      overlapsPerp = r.right > currentRect.left + 2 && r.left < currentRect.right - 2;
    }

    // Strongly prefer items aligned along the movement axis (console grid feel)
    const perpPenalty = overlapsPerp ? 0.8 : 2.6;
    // Reject far-off diagonal elements outside a generous cone unless nothing else exists
    const conePenalty = secondary > primary * 1.9 ? 1400 : 0;
    const score = primary + secondary * perpPenalty + conePenalty;

    if (score < bestScore) {
      bestScore = score;
      bestItem = cand.item;
    }
  }

  return bestItem;
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled]):not([aria-hidden='true'])",
  "select:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "a[href]",
  "tbody tr.cursor-pointer",
  "[data-nav-item='true']",
].join(", ");

function isElementVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < 6 || rect.height < 6) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) {
    return false;
  }
  // Ignore invisible backdrop buttons that fill the entire viewport
  if (
    el.tagName === "BUTTON" &&
    el.getAttribute("aria-label")?.toLowerCase().includes("close") &&
    rect.width > window.innerWidth * 0.5 &&
    rect.height > window.innerHeight * 0.5
  ) {
    return false;
  }
  return true;
}

/**
 * Finds the topmost open modal/drawer (z-50 fixed overlay), or falls back to the main document
 * so controller focus stays cleanly trapped inside modals when one is open!
 */
export function getActiveNavScope(): HTMLElement {
  const overlays = Array.from(document.querySelectorAll<HTMLElement>("div.fixed.inset-0")).filter((el) => {
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0;
  });
  if (overlays.length > 0) {
    return overlays[overlays.length - 1];
  }
  return document.body;
}

export function getNavigableElements(scope?: HTMLElement): HTMLElement[] {
  const root = scope || getActiveNavScope();
  const raw = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return raw.filter((el) => isElementVisible(el));
}

let currentFocusedEl: HTMLElement | null = null;

export function clearControllerFocus() {
  if (currentFocusedEl) {
    currentFocusedEl.removeAttribute("data-gp-focused");
    currentFocusedEl = null;
  }
  document.documentElement.removeAttribute("data-controller-nav");
}

export function getCurrentControllerFocus(): HTMLElement | null {
  if (currentFocusedEl && document.contains(currentFocusedEl) && isElementVisible(currentFocusedEl)) {
    const scope = getActiveNavScope();
    if (scope.contains(currentFocusedEl)) {
      return currentFocusedEl;
    }
  }
  return null;
}

export function setControllerFocus(el: HTMLElement | null) {
  if (currentFocusedEl && currentFocusedEl !== el) {
    currentFocusedEl.removeAttribute("data-gp-focused");
  }
  currentFocusedEl = el;
  if (!el) return;

  document.documentElement.setAttribute("data-controller-nav", "true");
  el.setAttribute("data-gp-focused", "true");

  // Make clickable rows focusable programmatically
  if (el.tagName === "TR" && !el.hasAttribute("tabindex")) {
    el.setAttribute("tabindex", "-1");
  }
  try {
    el.focus({ preventScroll: true });
  } catch {}
  try {
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  } catch {}
}

export function ensureInitialControllerFocus(): HTMLElement | null {
  const existing = getCurrentControllerFocus();
  if (existing) return existing;

  const scope = getActiveNavScope();
  const items = getNavigableElements(scope);
  if (items.length === 0) return null;

  // Prefer main stage elements over top header when no modal is open
  if (scope === document.body) {
    const mainEl = document.querySelector("main");
    if (mainEl) {
      const mainItems = items.filter((el) => mainEl.contains(el));
      if (mainItems.length > 0) {
        setControllerFocus(mainItems[0]);
        return mainItems[0];
      }
    }
  }

  setControllerFocus(items[0]);
  return items[0];
}

export function moveControllerFocus(direction: NavDirection): HTMLElement | null {
  const scope = getActiveNavScope();
  const items = getNavigableElements(scope);
  if (items.length === 0) return null;

  const current = getCurrentControllerFocus();
  if (!current) {
    return ensureInitialControllerFocus();
  }

  // If focused on a range slider, Left/Right adjusts the slider value cleanly!
  if (current.tagName === "INPUT" && (current as HTMLInputElement).type === "range") {
    if (direction === "left" || direction === "right") {
      const inp = current as HTMLInputElement;
      const step = Number(inp.step) || 1;
      const min = Number(inp.min) || 0;
      const max = Number(inp.max) || 100;
      const curVal = Number(inp.value) || 0;
      const nextVal = Math.max(min, Math.min(max, curVal + (direction === "right" ? step : -step)));
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(inp, String(nextVal));
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      return current;
    }
  }

  const currentRect = current.getBoundingClientRect();
  const candidates: Array<SpatialCandidate<HTMLElement>> = items
    .filter((el) => el !== current)
    .map((item) => {
      const r = item.getBoundingClientRect();
      return {
        item,
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      };
    });

  const next = findBestSpatialTarget(
    {
      left: currentRect.left,
      top: currentRect.top,
      right: currentRect.right,
      bottom: currentRect.bottom,
      width: currentRect.width,
      height: currentRect.height,
    },
    candidates,
    direction
  );

  if (next) {
    setControllerFocus(next);
    return next;
  }
  return null;
}

/**
 * Cycles a native `<select>` element cleanly via controller without opening a mouse-trapping OS dropdown!
 */
export function cycleSelectElement(sel: HTMLSelectElement, delta: 1 | -1): boolean {
  const opts = Array.from(sel.options).filter((o) => !o.disabled);
  if (opts.length <= 1) return false;
  const curIdx = opts.findIndex((o) => o.value === sel.value);
  const nextIdx = (curIdx + delta + opts.length) % opts.length;
  const nextVal = opts[nextIdx].value;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  setter?.call(sel, nextVal);
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

/**
 * Activates the currently controller-focused element (click button, cycle select, toggle checkbox, open row).
 */
export function activateCurrentControllerFocus(): boolean {
  const el = getCurrentControllerFocus() || ensureInitialControllerFocus();
  if (!el) return false;

  if (el.tagName === "SELECT") {
    return cycleSelectElement(el as HTMLSelectElement, 1);
  }
  if (el.tagName === "INPUT") {
    const inp = el as HTMLInputElement;
    if (inp.type === "checkbox" || inp.type === "radio") {
      inp.click();
      return true;
    }
    inp.focus();
    return true;
  }
  el.click();
  return true;
}

/**
 * Smoothly scrolls the nearest scrollable pane when tilting the Right Analog Stick.
 */
export function scrollWithRightStick(deltaY: number) {
  const focusEl = getCurrentControllerFocus();
  let node: HTMLElement | null = focusEl;
  while (node && node !== document.body) {
    const st = window.getComputedStyle(node);
    if ((st.overflowY === "auto" || st.overflowY === "scroll") && node.scrollHeight > node.clientHeight + 8) {
      node.scrollTop += deltaY;
      return;
    }
    node = node.parentElement;
  }
  // Fallback: find the largest visible scrollable container in the active scope
  const scope = getActiveNavScope();
  const scrollables = Array.from(scope.querySelectorAll<HTMLElement>("*")).filter((el) => {
    const st = window.getComputedStyle(el);
    return (st.overflowY === "auto" || st.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 20;
  });
  if (scrollables.length > 0) {
    scrollables[0].scrollTop += deltaY;
  }
}
