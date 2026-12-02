import "server-only";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import type { PayfxLine, PayfxOrder } from "./store";

/** Encrypt access details (API keys, logins) with CREDENTIALS_ENCRYPTION_KEY when it's set. */
export function sealAccess(value: string): { value: string; encrypted: boolean } {
  try {
    return { value: encryptSecret(value), encrypted: true };
  } catch {
    return { value, encrypted: false };
  }
}

export function openAccess(entry?: { value: string; encrypted: boolean }): string | null {
  if (!entry?.value) return null;
  if (!entry.encrypted) return entry.value;
  try {
    return decryptSecret(entry.value);
  } catch {
    return null;
  }
}

/** When a paid service runs out, from its period ("12 months", "6 months", "One time"…). */
export function serviceDates(line: Pick<PayfxLine, "period">, order: Pick<PayfxOrder, "paidAt" | "createdAt">) {
  const start = new Date(order.paidAt ?? order.createdAt);
  const m = /(\d+)\s*(month|year)/i.exec(line.period);
  if (!m) return { start, end: null as Date | null, active: true };
  const end = new Date(start);
  end.setMonth(end.getMonth() + Number(m[1]) * (m[2].toLowerCase().startsWith("year") ? 12 : 1));
  return { start, end, active: end.getTime() > Date.now() };
}
