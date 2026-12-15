import "server-only";
import type { CurrencyCode } from "./catalog";
import { envValue } from "@/lib/env";
import type { PayfxOrder } from "./store";

/**
 * Flutterwave + Paystack for PayFX, ported from payfx (src/gateways/*).
 * Supports NGN and USD. Keys: FLUTTERWAVE_SECRET_KEY (or FLW_SECRET_KEY) and
 * PAYSTACK_SECRET_KEY. Currencies each account can take: PAYFX_FLW_CURRENCIES
 * (default NGN,USD) and PAYFX_PAYSTACK_CURRENCIES (default NGN).
 */
export type GatewayId = "flutterwave" | "paystack";

interface Verified { paid: boolean; status: string; transactionId: string; channel?: string; paidAt?: string }

const list = (v: string | undefined, d: string) => (v || d).split(",").map((c) => c.trim().toUpperCase()).filter(Boolean) as CurrencyCode[];

// Test-only overrides for the gateway API base URLs.
const FLW = () => process.env.PAYFX_FLW_API_BASE || "https://api.flutterwave.com/v3";
const PS = () => process.env.PAYFX_PAYSTACK_API_BASE || "https://api.paystack.co";

const flwSecret = () => envValue("FLUTTERWAVE_SECRET_KEY") || envValue("FLW_SECRET_KEY");
/** Public key for the on-site (inline) Flutterwave card form. Safe to send to the browser. */
const flwPublic = () => envValue("FLUTTERWAVE_PUBLIC_KEY") || envValue("FLW_PUBLIC_KEY") || envValue("NEXT_PUBLIC_FLUTTERWAVE_PUBLIC_KEY");
const psSecret = () => envValue("PAYSTACK_SECRET_KEY");

async function call<T>(url: string, secret: string, init: RequestInit, ok: (json: Record<string, unknown>) => boolean, name: string): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !ok(json)) throw new Error(`${name}: ${(json.message as string) || res.status}`);
  return json.data as T;
}

const flutterwave = {
  configured: () => Boolean(flwSecret()),
  publicKey: () => flwPublic(),
  currencies: () => list(envValue("PAYFX_FLW_CURRENCIES"), "NGN,USD"),
  async initialize(order: PayfxOrder, redirectUrl: string, businessName: string) {
    const data = await call<{ link: string }>(`${FLW()}/payments`, flwSecret(), {
      method: "POST",
      body: JSON.stringify({
        tx_ref: order.payRef,
        amount: order.total,
        currency: order.currency,
        redirect_url: redirectUrl,
        customer: { email: order.customer.email, name: order.customer.name, phonenumber: order.customer.phone || undefined },
        customizations: { title: businessName, description: `Invoice ${order.invoiceNumber}` },
        meta: { invoice: order.invoiceNumber },
      }),
    }, (j) => j.status === "success", "Flutterwave");
    return data.link;
  },
  async verify(order: PayfxOrder, payRef: string, transactionId?: string): Promise<Verified> {
    const url = transactionId && /^\d+$/.test(transactionId)
      ? `${FLW()}/transactions/${transactionId}/verify`
      : `${FLW()}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(payRef)}`;
    const d = await call<Record<string, unknown>>(url, flwSecret(), { method: "GET" }, (j) => j.status === "success", "Flutterwave");
    const paid = d.tx_ref === payRef && d.status === "successful" && d.currency === order.currency
      && Math.round(Number(d.amount) * 100) >= Math.round(order.total * 100);
    return { paid, status: String(d.status), transactionId: String(d.id), channel: d.payment_type as string, paidAt: d.created_at as string };
  },
};

const paystack = {
  configured: () => Boolean(psSecret()),
  currencies: () => list(envValue("PAYFX_PAYSTACK_CURRENCIES"), "NGN"),
  async initialize(order: PayfxOrder, callbackUrl: string) {
    return (await paystack.start(order, callbackUrl)).url;
  },
  /** Starts a transaction; the access code opens Paystack's card form on our own page. */
  async start(order: PayfxOrder, callbackUrl: string) {
    const data = await call<{ authorization_url: string; access_code: string }>(`${PS()}/transaction/initialize`, psSecret(), {
      method: "POST",
      body: JSON.stringify({
        email: order.customer.email,
        amount: Math.round(order.total * 100),
        currency: order.currency,
        reference: order.payRef,
        callback_url: callbackUrl,
        metadata: {
          invoice: order.invoiceNumber,
          custom_fields: [
            { display_name: "Invoice", variable_name: "invoice", value: order.invoiceNumber },
            { display_name: "Customer", variable_name: "customer", value: order.customer.name },
          ],
        },
      }),
    }, (j) => j.status !== false, "Paystack");
    return { url: data.authorization_url, accessCode: data.access_code };
  },
  async verify(order: PayfxOrder, payRef: string): Promise<Verified> {
    const d = await call<Record<string, unknown>>(`${PS()}/transaction/verify/${encodeURIComponent(payRef)}`, psSecret(), { method: "GET" }, (j) => j.status !== false, "Paystack");
    const paid = d.status === "success" && d.currency === order.currency && Number(d.amount) >= Math.round(order.total * 100);
    return { paid, status: String(d.status), transactionId: String(d.id), channel: d.channel as string, paidAt: (d.paid_at || d.paidAt) as string };
  },
};

export const GATEWAYS = { flutterwave, paystack } as const;

/** Card gateways in order of preference: the first one switched on is the default. */
export const CARD_GATEWAYS = ["flutterwave", "paystack"] as const;

/** Which gateways the admin has switched on for NEW payments (Admin > Settings). Flutterwave on, Paystack off by default. */
export const DEFAULT_SWITCHES: Record<GatewayId, boolean> = { flutterwave: true, paystack: false };

export async function getGatewaySwitches(): Promise<Record<GatewayId, boolean>> {
  const { getSetting } = await import("./settings");
  const saved = (await getSetting<Partial<Record<GatewayId, boolean>>>("gateways")) ?? {};
  return {
    flutterwave: typeof saved.flutterwave === "boolean" ? saved.flutterwave : DEFAULT_SWITCHES.flutterwave,
    paystack: typeof saved.paystack === "boolean" ? saved.paystack : DEFAULT_SWITCHES.paystack,
  };
}

export interface GatewayState { on: boolean; currencies: string[]; configured: boolean; enabled: boolean }

/**
 * Gateways that can take NEW payments: key set in Vercel AND switched on in the admin.
 * (Checking an existing payment only needs the key, so turning a gateway off never loses a payment.)
 */
export async function gatewayStatus(): Promise<Record<GatewayId, GatewayState>> {
  const sw = await getGatewaySwitches();
  const state = (g: GatewayId): GatewayState => {
    const configured = GATEWAYS[g].configured();
    return { on: configured && sw[g], currencies: GATEWAYS[g].currencies(), configured, enabled: sw[g] };
  };
  return { flutterwave: state("flutterwave"), paystack: state("paystack") };
}

/** Card gateways that can take a new payment in this currency, in order of preference. */
export async function usableGateways(currency: string): Promise<GatewayId[]> {
  const st = await gatewayStatus();
  return CARD_GATEWAYS.filter((g) => st[g].on && st[g].currencies.includes(currency));
}
