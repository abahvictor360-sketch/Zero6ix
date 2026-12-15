import "server-only";
import { getSetting } from "./settings";

/**
 * "Pay by invoice link": instead of a card gateway, each service has a ready-made
 * Stripe invoice link. The customer enters their details, pays on that link, then
 * tells us they've paid; an admin approves it in /checkout-admin, which marks the
 * order paid and emails the per-service receipts.
 *
 * Saved in payfx_settings under "invoice_links"; the defaults below apply until
 * the admin saves their own.
 */
export interface InvoiceLink {
  url: string;
  /** What the Stripe invoice charges, in US dollars. Empty: the site price. */
  amountUsd?: number;
  /** Button wording on a single-service page: "Pay for <label>". Empty: the service name. */
  label?: string;
}

export interface InvoiceLinkSettings {
  /** On: card gateways are off and customers pay through these links. */
  enabled: boolean;
  /** Keyed by product id (Admin > Items). */
  links: Record<string, InvoiceLink>;
}

export const INVOICE_LINKS_KEY = "invoice_links";

export const DEFAULT_INVOICE_LINKS: InvoiceLinkSettings = {
  enabled: true,
  links: {
    // Hostinger: daily website backup
    "daily-backup": {
      url: "https://buy.stripe.com/6oUeVcdm3e4hdEn9tzbEA09",
      label: "hosting daily backup",
    },
    // Sentry: error and uptime monitoring
    monitoring: {
      url: "https://invoice.stripe.com/i/acct_1QF3voAEFxFU9971/live_YWNjdF8xUUYzdm9BRUZ4RlU5OTcxLF9Wb2Uzc0x0MUh1NERGWmJVcm5USUFVVjhQT1RzSFpLLDE4NzkwMTM3Mg0200dbLACSuB?s=em",
    },
  },
};

/** Only https links are accepted. */
export function cleanInvoiceUrl(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && s.length <= 2000 ? u.toString() : null;
  } catch {
    return null;
  }
}

const cleanAmount = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 && v < 1_000_000 ? Math.round(v * 100) / 100 : undefined;
};

/** The saved links, or the defaults above. */
export async function getInvoiceLinks(): Promise<InvoiceLinkSettings> {
  const saved = await getSetting<Partial<InvoiceLinkSettings>>(INVOICE_LINKS_KEY);
  if (!saved || typeof saved !== "object") return DEFAULT_INVOICE_LINKS;
  const links: Record<string, InvoiceLink> = {};
  for (const [id, l] of Object.entries(saved.links ?? {})) {
    const url = cleanInvoiceUrl(l?.url);
    if (url) links[id] = { url, amountUsd: cleanAmount(l?.amountUsd), label: typeof l?.label === "string" ? l.label.slice(0, 60) : DEFAULT_INVOICE_LINKS.links[id]?.label };
  }
  return { enabled: typeof saved.enabled === "boolean" ? saved.enabled : DEFAULT_INVOICE_LINKS.enabled, links };
}

/** The invoice link for a product, when "pay by invoice link" is on. */
export const linkFor = (s: InvoiceLinkSettings, productId: string): InvoiceLink | null =>
  (s.enabled && s.links[productId]) || null;

export { cleanAmount as cleanInvoiceAmount };
