import type { LogoKey } from "./catalog";
import { LOGOS } from "./icons";

/** Colours for a service's own pay page, matching the service's brand. */
export interface ServiceTheme {
  /** Main brand colour (buttons, highlights). */
  primary: string;
  /** Darker shade for the page header. */
  deep: string;
  /** Very light tint for backgrounds. */
  soft: string;
  /** Text colour that reads on `primary`. */
  ink: string;
  /** Text colour that reads on `deep`. */
  deepInk: string;
  /**
   * Page layout, so services don't all look alike:
   * "split"       header, service on the left, form on the right
   * "service-top" header, then the service, then the form below (one column)
   * "form-top"    dark page, compact centred header, the form first, the service below
   */
  layout: "split" | "service-top" | "form-top";
}

// Hand-picked palettes where the brand has a well-known look.
type Palette = Omit<ServiceTheme, "ink" | "deepInk" | "layout"> & { layout?: ServiceTheme["layout"] };
const PALETTES: Partial<Record<LogoKey, Palette>> = {
  sentry: { primary: "#6C5FC7", deep: "#362D59", soft: "#F3F1FB", layout: "form-top" },       // Sentry purple
  cloudflare: { primary: "#F38020", deep: "#7A3B0C", soft: "#FEF3EA" },   // Cloudflare orange
  hostinger: { primary: "#673DE6", deep: "#140A33", soft: "#F4F3FB", layout: "service-top" },
  supabase: { primary: "#3ECF8E", deep: "#1C1C1C", soft: "#ECFBF4" },
  anthropic: { primary: "#D97757", deep: "#191919", soft: "#FBF1EC" },
  claude: { primary: "#D97757", deep: "#3D1F14", soft: "#FBF1EC" },
  googlemaps: { primary: "#1A73E8", deep: "#0B3C7A", soft: "#E8F0FE" },
  apple: { primary: "#111111", deep: "#000000", soft: "#F5F5F7" },
};

const hexToRgb = (h: string) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (r: number[]) => `#${r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: string, b: string, t: number) => { const x = hexToRgb(a), y = hexToRgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = (h: string) => { const [r, g, b] = hexToRgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const inkOn = (h: string) => (lum(h) > 0.6 ? "#111111" : "#FFFFFF");

export function serviceTheme(logo: LogoKey): ServiceTheme {
  const base = LOGOS[logo]?.color ?? "#0F766E";
  const p: Palette = PALETTES[logo] ?? { primary: base, deep: mix(base, "#000000", 0.55), soft: mix(base, "#FFFFFF", 0.92) };
  return { ...p, layout: p.layout ?? "split", ink: inkOn(p.primary), deepInk: inkOn(p.deep) };
}
