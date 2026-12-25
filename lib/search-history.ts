export const SEARCH_HISTORY_STORAGE_KEY = "24fps-search-history";
const MAX_SEARCH_HISTORY = 20;

export function getSearchHistory(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string") continue;
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      clean.push(trimmed);
      if (clean.length >= MAX_SEARCH_HISTORY) break;
    }
    return clean;
  } catch {
    return [];
  }
}

function writeSearchHistory(items: string[]): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
    } else {
      localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {}
}

export function addSearchHistoryItem(query: string): string[] {
  const trimmed = query.trim();
  const current = getSearchHistory();
  if (!trimmed) return current;

  const lower = trimmed.toLowerCase();
  const next = [
    trimmed,
    ...current.filter((item) => item.toLowerCase() !== lower),
  ].slice(0, MAX_SEARCH_HISTORY);

  writeSearchHistory(next);
  return next;
}

export function removeSearchHistoryItem(query: string): string[] {
  const lower = query.trim().toLowerCase();
  const next = getSearchHistory().filter((item) => item.toLowerCase() !== lower);
  writeSearchHistory(next);
  return next;
}

export function clearSearchHistory(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
  } catch {}
}

export function filterSearchHistory(history: string[], query: string): string[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return history;

  const prefixMatches: string[] = [];
  const substringMatches: string[] = [];

  for (const item of history) {
    const lower = item.toLowerCase();
    if (lower.startsWith(normalized)) {
      prefixMatches.push(item);
    } else if (lower.includes(normalized)) {
      substringMatches.push(item);
    }
  }

  return [...prefixMatches, ...substringMatches];
}
