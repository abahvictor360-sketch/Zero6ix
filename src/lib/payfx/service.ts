import "server-only";
import { openAccess, sealAccess, serviceDates } from "./access";
import type { PayfxLine, PayfxOrder } from "./store";

/** What the admin gives a customer to use a service. Stored encrypted as one blob. */
export interface ServiceDetails {
  loginUrl?: string;
  username?: string;
  password?: string;
  apiKey?: string;
  notes?: string;
}

export type ServiceStatus = "active" | "setting_up" | "suspended" | "cancelled";
export const STATUS_LABEL: Record<ServiceStatus | "expired", string> = {
  active: "Active", setting_up: "Being set up", suspended: "Suspended", cancelled: "Cancelled", expired: "Expired",
};

export interface ServiceEntry {
  secrets?: { value: string; encrypted: boolean };
  status?: ServiceStatus;
  renewsAt?: string;
  message?: string;
  updatedAt: string;
  by: string;
}

export function sealDetails(d: ServiceDetails) {
  const clean = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v ?? "").trim()]).filter(([, v]) => v));
  return Object.keys(clean).length ? sealAccess(JSON.stringify(clean)) : undefined;
}

/** Everything the dashboard shows for one service, including admin overrides. */
export function serviceView(order: PayfxOrder, line: PayfxLine) {
  const entry = order.services?.[line.id];
  let details: ServiceDetails = {};
  const raw = openAccess(entry?.secrets);
  if (raw) {
    try { details = JSON.parse(raw) as ServiceDetails; } catch { details = { notes: raw }; }
  } else {
    // Older free-text access details.
    const legacy = openAccess(order.access?.[line.id]);
    if (legacy) details = { notes: legacy };
  }
  const dates = serviceDates(line, order);
  const end = entry?.renewsAt ? new Date(entry.renewsAt) : dates.end;
  const expired = Boolean(end && end.getTime() < Date.now());
  const status: ServiceStatus | "expired" = entry?.status && entry.status !== "active" ? entry.status : expired ? "expired" : "active";
  return {
    details,
    hasDetails: Object.values(details).some(Boolean),
    start: dates.start,
    end,
    status,
    active: status === "active",
    /** The renewal date has passed (independent of the admin's status). */
    expired,
    message: entry?.message ?? "",
    updatedAt: entry?.updatedAt ?? order.access?.[line.id]?.updatedAt ?? null,
    rawStatus: entry?.status ?? "active",
    renewsOverride: entry?.renewsAt ?? "",
  };
}
