import "server-only";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeEqual } from "@/lib/crypto";
import { customerSign } from "./admin-auth";

/**
 * Customer sign-in for /account: a one-time link emailed to the address used
 * at checkout (valid 20 minutes), then a 30-day session cookie. No passwords.
 */
const COOKIE = "wp_customer";
const SESSION_TTL = 60 * 60 * 24 * 30;
const LINK_TTL = 60 * 20;
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString("utf8");
const normal = (e: string) => e.trim().toLowerCase();

export function createCustomerToken(email: string) {
  const payload = b64(JSON.stringify({ e: normal(email), x: Math.floor(Date.now() / 1000) + LINK_TTL, n: randomBytes(9).toString("base64url") }));
  return `${payload}.${customerSign("link", payload)}`;
}

export function readCustomerToken(token: string): { email: string; nonce: string } | null {
  const [payload, sig] = String(token).split(".");
  const expected = payload ? customerSign("link", payload) : "";
  if (!payload || !sig || !expected || !safeEqual(sig, expected)) return null;
  try {
    const { e, x, n } = JSON.parse(unb64(payload)) as { e: string; x: number; n: string };
    return e && n && x >= Date.now() / 1000 ? { email: e, nonce: n } : null;
  } catch {
    return null;
  }
}

export async function startCustomerSession(email: string) {
  const exp = String(Math.floor(Date.now() / 1000) + SESSION_TTL);
  const payload = `${b64(normal(email))}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${customerSign("session", payload)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_TTL,
  });
}

export async function endCustomerSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in customer's email, or null. */
export async function currentCustomer(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  const [e, exp, sig] = raw.split(".");
  if (!e || !exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return null;
  const expected = customerSign("session", `${e}.${exp}`);
  return expected && safeEqual(sig, expected) ? unb64(e) : null;
}

export async function requireCustomer(): Promise<string> {
  const email = await currentCustomer();
  if (!email) redirect("/account/login");
  return email;
}

/* Per-instance throttle: 5 link requests per IP per 15 minutes. Used links are remembered per instance. */
const hits = new Map<string, number[]>();
export async function customerThrottle() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 15 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length <= 5;
}
export const usedCustomerNonces = new Set<string>();
