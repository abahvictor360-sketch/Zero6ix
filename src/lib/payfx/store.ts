import "server-only";
import { randomBytes } from "node:crypto";
import type { CurrencyCode, LogoKey } from "./catalog";
import { envValue } from "@/lib/env";

/**
 * PayFX orders live in the Supabase table public.payfx_orders, shared with
 * payfx.vercel.app (same shape, same invoice-number sequence). Uses the
 * service-role key over REST, so this module must only run on the server.
 *
 * Env: PAYFX_SUPABASE_URL (or SUPABASE_URL) + PAYFX_SUPABASE_SERVICE_ROLE_KEY.
 * Deliberately separate from NEXT_PUBLIC_SUPABASE_* so it never switches on
 * Web Purchase accounts.
 */
export interface PayfxLine {
  id: string;
  name: string;
  subtitle?: string;
  period: string;
  purpose: string;
  amount: number;     // in the order currency
  ngnAmount: number;
  logo: LogoKey;
  /** Pay-by-invoice-link orders: the ready-made invoice this service is paid on. */
  payUrl?: string;
}

export interface TransferReceipt {
  path: string;
  name: string;
  mime: string;
  size: number;
  uploadedAt: string;
  senderName?: string;
  note?: string;
}

export interface TransferInfo {
  /**
   * Also used for invoice-link orders: "awaiting_receipt" = not reported yet,
   * "submitted" = the customer says they've paid and an admin needs to approve.
   * "awaiting_receipt": chose transfer, nothing uploaded; "submitted": receipt waiting for the admin. */
  status: "awaiting_receipt" | "submitted" | "rejected" | "confirmed";
  /** End of the countdown shown to the customer. */
  dueAt?: string;
  receipts: TransferReceipt[];
  rejectedReason?: string;
  /** Invoice-link orders: each time the customer said "I've paid" (with an optional reference or note). */
  reports?: { at: string; reference?: string; note?: string }[];
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface PayfxOrder {
  ref: string;
  invoiceNumber: string;
  status: "pending" | "paid";
  gateway: "stripe" | "flutterwave" | "paystack" | "transfer" | "invoice_link";
  /** Stripe PaymentIntent for the current attempt. */
  stripeIntent?: string;
  payRef: string;
  attempts?: number;
  customer: { name: string; email: string; phone: string; company: string };
  currency: CurrencyCode;
  rate: number;
  items: PayfxLine[];
  total: number;
  ngnTotal: number;
  createdAt: string;
  updatedAt?: string;
  paidAt?: string;
  paidRef?: string;
  transactionId?: string;
  channel?: string;
  source?: string;
  /** Set when an admin records a payment made outside the gateways. */
  manualPayment?: { method: string; reference: string; note: string; by: string };
  /** Private note from the admin (never shown to the customer). */
  adminNote?: string;
  /** Direct bank transfer: receipts the customer uploaded and the admin's decision. */
  transfer?: TransferInfo;
  /** Per-service details the admin manages (login details, status, renewal date), keyed by line id. */
  services?: Record<string, import("./service").ServiceEntry>;
  /** Older free-text access details per service (keyed by line id). */
  access?: Record<string, { value: string; encrypted: boolean; updatedAt: string; by: string }>;
  /** Set on payment links created in the admin (/checkout/link/<ref>). */
  link?: { createdBy: string; message?: string; expiresAt?: string };
}

/** Unguessable order reference, used in invoice and payment-link URLs. */
export const newOrderRef = () =>
  `PFX-${Date.now().toString(36).toUpperCase()}-${randomBytes(6).toString("hex").toUpperCase()}`;

export const linkExpired = (o: Pick<PayfxOrder, "status" | "link">) =>
  o.status !== "paid" && Boolean(o.link?.expiresAt) && new Date(o.link!.expiresAt!).getTime() < Date.now();

const base = () => (envValue("PAYFX_SUPABASE_URL") || envValue("SUPABASE_URL")).replace(/\/$/, "");
const key = () => envValue("PAYFX_SUPABASE_SERVICE_ROLE_KEY");
export const storeConfigured = () => Boolean(base() && key());

async function rest<T>(query: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${base()}/rest/v1/payfx_orders${query}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...supabaseAuthHeaders(key()),
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

interface Row { ref: string; invoice_number: string; status: PayfxOrder["status"]; data: PayfxOrder }
const toOrder = (row?: Row | null): PayfxOrder | null =>
  row ? { ...row.data, ref: row.ref, invoiceNumber: row.invoice_number, status: row.status } : null;
const eq = (v: string) => `eq.${encodeURIComponent(v)}`;

export async function createOrder(order: Omit<PayfxOrder, "invoiceNumber">) {
  const [row] = await rest<Row[]>("", {
    method: "POST",
    body: JSON.stringify({ ref: order.ref, email: order.customer.email, status: order.status, data: order }),
  });
  return toOrder(row)!;
}

export async function getOrder(ref: string) {
  if (!/^[A-Z0-9-]{6,80}$/i.test(ref)) return null;
  const [row] = await rest<Row[]>(`?ref=${eq(ref)}&limit=1`);
  return toOrder(row);
}

export async function updateOrder(ref: string, patch: Partial<PayfxOrder>) {
  const order = await getOrder(ref);
  if (!order) return null;
  const next = { ...order, ...patch, updatedAt: new Date().toISOString() };
  const [row] = await rest<Row[]>(`?ref=${eq(ref)}`, {
    method: "PATCH",
    body: JSON.stringify({ status: next.status, data: next, updated_at: next.updatedAt }),
  });
  return toOrder(row);
}

export async function findByInvoice(invoiceNumber: string, email: string) {
  const inv = String(invoiceNumber).trim();
  if (!/^[A-Z0-9-]{3,40}$/i.test(inv)) return null;
  const [row] = await rest<Row[]>(`?invoice_number=ilike.${encodeURIComponent(inv)}&email=${eq(String(email).trim().toLowerCase())}&limit=1`);
  return toOrder(row);
}

/**
 * Legacy keys (JWTs, "eyJ...") go in both headers; the newer sb_publishable_ /
 * sb_secret_ keys must only be sent as `apikey` (they are not JWTs).
 */
export function supabaseAuthHeaders(k: string): Record<string, string> {
  return k.startsWith("eyJ") ? { apikey: k, Authorization: `Bearer ${k}` } : { apikey: k };
}

/** All orders for one customer email, newest first. */
export async function listOrdersByEmail(email: string) {
  const e = String(email).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) return [];
  const rows = await rest<Row[]>(`?email=${eq(e)}&order=data->>createdAt.desc&limit=200`);
  return rows.map((r) => toOrder(r)!);
}
