import type { CustomThemeColors } from "@/lib/themes";

const MAX_CACHE_ENTRIES = 60;
const colorCache = new Map<string, CustomThemeColors | null>();
const inFlightExtractions = new Map<string, Promise<CustomThemeColors | null>>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;

  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }

  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hn < 60) {
    [r, g, b] = [c, x, 0];
  } else if (hn < 120) {
    [r, g, b] = [x, c, 0];
  } else if (hn < 180) {
    [r, g, b] = [0, c, x];
  } else if (hn < 240) {
    [r, g, b] = [0, x, c];
  } else if (hn < 300) {
    [r, g, b] = [x, 0, c];
  } else {
    [r, g, b] = [c, 0, x];
  }

  const toHex = (v: number) =>
    Math.round(clamp(v + m, 0, 1) * 255)
      .toString(16)
      .padStart(2, "0");

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function buildSampleUrl(rawUrl: string): string {
  if (rawUrl.includes("image.tmdb.org/t/p/")) {
    return rawUrl.replace(/\/t\/p\/[^/]+\//, "/t/p/w300/");
  }
  return rawUrl;
}

function derivePaletteFromPixels(data: Uint8ClampedArray): CustomThemeColors {
  const BIN_COUNT = 24;
  const binWeights = new Float64Array(BIN_COUNT);
  const binSin = new Float64Array(BIN_COUNT);
  const binCos = new Float64Array(BIN_COUNT);
  const binSat = new Float64Array(BIN_COUNT);

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;

    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (l < 0.08 || l > 0.92 || s < 0.12) continue;

    const lightFactor = 1 - Math.abs(l - 0.5) * 1.4;
    const weight = s * s * Math.max(0.15, lightFactor);
    const bin = Math.floor(h / (360 / BIN_COUNT)) % BIN_COUNT;
    const rad = (h * Math.PI) / 180;

    binWeights[bin] += weight;
    binSin[bin] += Math.sin(rad) * weight;
    binCos[bin] += Math.cos(rad) * weight;
    binSat[bin] += s * weight;
  }

  let bestBin = -1;
  let bestScore = 0;

  for (let b = 0; b < BIN_COUNT; b++) {
    const prev = (b - 1 + BIN_COUNT) % BIN_COUNT;
    const next = (b + 1) % BIN_COUNT;
    const score = binWeights[b] + 0.35 * (binWeights[prev] + binWeights[next]);
    if (score > bestScore) {
      bestScore = score;
      bestBin = b;
    }
  }

  if (bestBin === -1 || bestScore < 0.6) {
    return {
      accent: "#d4d4d8",
      ring: "#d4d4d8",
      background: "#121315",
      card: "#1a1b1f",
      menu: "#222328",
      text: "#ededf0",
    };
  }

  const neighborBins = [
    (bestBin - 1 + BIN_COUNT) % BIN_COUNT,
    bestBin,
    (bestBin + 1) % BIN_COUNT,
  ];

  let totalWeight = 0;
  let sumSin = 0;
  let sumCos = 0;
  let sumSat = 0;

  for (const bin of neighborBins) {
    totalWeight += binWeights[bin];
    sumSin += binSin[bin];
    sumCos += binCos[bin];
    sumSat += binSat[bin];
  }

  const hue = ((Math.atan2(sumSin, sumCos) * 180) / Math.PI + 360) % 360;
  const avgSat = totalWeight > 0 ? sumSat / totalWeight : 0.45;

  const accent = hslToHex(hue, clamp(avgSat * 1.05, 0.5, 0.78), 0.66);

  return {
    accent,
    ring: accent,
    background: hslToHex(hue, clamp(avgSat * 0.35, 0.08, 0.24), 0.085),
    card: hslToHex(hue, clamp(avgSat * 0.32, 0.08, 0.22), 0.12),
    menu: hslToHex(hue, clamp(avgSat * 0.3, 0.08, 0.2), 0.155),
    text: hslToHex(hue, clamp(avgSat * 0.12, 0.02, 0.08), 0.93),
  };
}

function writeCache(key: string, value: CustomThemeColors | null) {
  if (colorCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = colorCache.keys().next().value;
    if (oldest !== undefined) colorCache.delete(oldest);
  }
  colorCache.set(key, value);
}

export function extractBannerThemeColors(
  rawUrl: string
): Promise<CustomThemeColors | null> {
  if (typeof window === "undefined" || !rawUrl) return Promise.resolve(null);

  const sampleUrl = buildSampleUrl(rawUrl);
  if (colorCache.has(sampleUrl)) {
    return Promise.resolve(colorCache.get(sampleUrl) ?? null);
  }

  const pending = inFlightExtractions.get(sampleUrl);
  if (pending) return pending;

  const promise = new Promise<CustomThemeColors | null>((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";

    img.onload = () => {
      try {
        const w = 48;
        const h = 27;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          writeCache(sampleUrl, null);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);
        const palette = derivePaletteFromPixels(data);
        writeCache(sampleUrl, palette);
        resolve(palette);
      } catch {
        writeCache(sampleUrl, null);
        resolve(null);
      }
    };

    img.onerror = () => {
      writeCache(sampleUrl, null);
      resolve(null);
    };

    img.src = sampleUrl;
  }).finally(() => {
    inFlightExtractions.delete(sampleUrl);
  });

  inFlightExtractions.set(sampleUrl, promise);
  return promise;
}
