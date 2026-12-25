export type ArrowDirection = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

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

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.getAttribute("aria-hidden") === "true") return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }
  );
}

export function moveFocusSpatially(
  container: HTMLElement,
  direction: ArrowDirection
): HTMLElement | null {
  const candidates = getFocusableElements(container);
  if (candidates.length === 0) return null;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !container.contains(active) || !candidates.includes(active)) {
    const preferred = container.querySelector<HTMLElement>(
      '[data-action="stream"]:not([disabled])'
    );
    const target = preferred ?? candidates[0];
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
      const score = dy + Math.abs(dx) * 0.65;
      if (!bestFallback || score < bestFallback.score) {
        bestFallback = { el, score };
      }
    } else if (direction === "ArrowUp") {
      if (dy >= -4) continue;
      const score = -dy + Math.abs(dx) * 0.65;
      if (!bestFallback || score < bestFallback.score) {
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
