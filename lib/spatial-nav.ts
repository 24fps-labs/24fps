export type ArrowDirection = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const NON_INPUT_FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

export interface MoveFocusOptions {
  /** Skip text inputs/selects/textareas so arrow keys don't get trapped inside fields. */
  excludeInputs?: boolean;
  initialFocus?: "preferred" | "viewport-first";
  preferredSelector?: string;
  /** Prefer candidates closest horizontally to this X coordinate when entering a container. */
  preferredX?: number;
  /** Skip visually hidden (opacity: 0) elements unless already focused. */
  skipInvisible?: boolean;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    Boolean(el.isContentEditable)
  );
}

export function getFocusableElements(
  container: HTMLElement,
  options?: Pick<MoveFocusOptions, "excludeInputs" | "skipInvisible">
): HTMLElement[] {
  const active = document.activeElement;
  const selector = options?.excludeInputs
    ? NON_INPUT_FOCUSABLE_SELECTOR
    : FOCUSABLE_SELECTOR;
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => {
      if (options?.excludeInputs && isTypingTarget(el)) return false;
      if (el.getAttribute("aria-hidden") === "true" || el.closest('[aria-hidden="true"]')) {
        return false;
      }
      if (el.closest("[inert]")) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const style = window.getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") return false;
      if (options?.skipInvisible && el !== active && Number.parseFloat(style.opacity) === 0) {
        return false;
      }
      return true;
    }
  );
}

function pickInitialTarget(
  container: HTMLElement,
  candidates: HTMLElement[],
  options?: MoveFocusOptions
): HTMLElement {
  const mode = options?.initialFocus ?? "preferred";
  if (mode === "viewport-first") {
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const visible = candidates.filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
    });
    const pool = visible.length > 0 ? visible : candidates;

    if (options?.preferredX !== undefined && pool.length > 1) {
      const topMost = Math.min(...pool.map((el) => el.getBoundingClientRect().top));
      const topBand = pool.filter((el) => el.getBoundingClientRect().top - topMost <= 64);
      let best = topBand[0];
      let bestDist = Infinity;
      for (const el of topBand) {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.left + rect.width / 2 - options.preferredX);
        if (dist < bestDist) {
          bestDist = dist;
          best = el;
        }
      }
      return best;
    }

    return pool[0];
  }

  const preferredSelector =
    options?.preferredSelector ?? '[data-action="stream"]:not([disabled])';
  const preferred = container.querySelector<HTMLElement>(preferredSelector);
  return preferred && candidates.includes(preferred) ? preferred : candidates[0];
}

export function moveFocusSpatially(
  container: HTMLElement,
  direction: ArrowDirection,
  options?: MoveFocusOptions
): HTMLElement | null {
  const candidates = getFocusableElements(container, options);
  if (candidates.length === 0) return null;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !container.contains(active) || !candidates.includes(active)) {
    const target = pickInitialTarget(container, candidates, options);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    return target;
  }

  const from = active.getBoundingClientRect();
  const ax = from.left + from.width / 2;
  const ay = from.top + from.height / 2;

  let bestAligned: { el: HTMLElement; score: number } | null = null;
  let bestFallback: { el: HTMLElement; score: number } | null = null;

  for (const el of candidates) {
    if (el === active) continue;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = cx - ax;
    const dy = cy - ay;

    if (direction === "ArrowRight") {
      if (dx <= 2) continue;
      const overlapY = Math.min(from.bottom, rect.bottom) - Math.max(from.top, rect.top);
      const score = overlapY > 0 ? dx + Math.abs(dy) * 0.25 : dx + Math.abs(dy) * 2.5;
      if (overlapY > 0) {
        if (!bestAligned || score < bestAligned.score) bestAligned = { el, score };
      } else if (!bestFallback || score < bestFallback.score) {
        bestFallback = { el, score };
      }
    } else if (direction === "ArrowLeft") {
      if (dx >= -2) continue;
      const overlapY = Math.min(from.bottom, rect.bottom) - Math.max(from.top, rect.top);
      const adx = -dx;
      const score = overlapY > 0 ? adx + Math.abs(dy) * 0.25 : adx + Math.abs(dy) * 2.5;
      if (overlapY > 0) {
        if (!bestAligned || score < bestAligned.score) bestAligned = { el, score };
      } else if (!bestFallback || score < bestFallback.score) {
        bestFallback = { el, score };
      }
    } else if (direction === "ArrowDown") {
      if (dy <= 4) continue;
      const overlapX = Math.min(from.right, rect.right) - Math.max(from.left, rect.left);
      const score = overlapX > 0 ? dy + Math.abs(dx) * 0.25 : dy + Math.abs(dx) * 1.5;
      if (overlapX > 0) {
        if (!bestAligned || score < bestAligned.score) bestAligned = { el, score };
      } else if (!bestFallback || score < bestFallback.score) {
        bestFallback = { el, score };
      }
    } else if (direction === "ArrowUp") {
      if (dy >= -4) continue;
      const ady = -dy;
      const overlapX = Math.min(from.right, rect.right) - Math.max(from.left, rect.left);
      const score = overlapX > 0 ? ady + Math.abs(dx) * 0.25 : ady + Math.abs(dx) * 1.5;
      if (overlapX > 0) {
        if (!bestAligned || score < bestAligned.score) bestAligned = { el, score };
      } else if (!bestFallback || score < bestFallback.score) {
        bestFallback = { el, score };
      }
    }
  }

  const winner = bestAligned?.el ?? bestFallback?.el ?? null;
  if (winner) {
    winner.focus({ preventScroll: true });
    winner.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }
  return winner;
}
