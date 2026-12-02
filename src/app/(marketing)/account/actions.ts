"use server";
import { redirect } from "next/navigation";
import { createCustomerToken, customerThrottle, endCustomerSession, readCustomerToken, startCustomerSession, usedCustomerNonces } from "@/lib/payfx/customer-auth";
import { listOrdersByEmail } from "@/lib/payfx/store";
import { publicSiteUrl } from "@/lib/payfx/site-url";
import { sendEmail } from "@/lib/email";
import { site } from "@/lib/site";
import type { ActionState } from "@/lib/validation";

const SENT = "If we have payments under that email, a sign-in link is on its way. It works once and expires in 20 minutes. Check spam if you don't see it.";

export async function customerLoginAction(_: ActionState | null, form: FormData): Promise<ActionState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter the email you used at checkout.", fieldErrors: { email: ["Enter a valid email"] } };
  if (!(await customerThrottle())) return { error: "Too many requests. Please wait a few minutes and try again." };
  const orders = await listOrdersByEmail(email).catch(() => []);
  if (orders.length) {
    const url = `${await publicSiteUrl()}/account/auth?t=${encodeURIComponent(createCustomerToken(email))}`;
    const ok = await sendEmail({
      to: email,
      subject: `Your ${site.name} sign-in link`,
      heading: "Sign in to your account",
      paragraphs: [
        "Tap the button to see the services you've paid for, your receipts and any payments waiting. The link works once and expires in 20 minutes.",
        "If you didn't ask for this, you can ignore this email.",
      ],
      cta: { label: "Sign in", url },
    });
    if (!ok) return { error: "We couldn't send the email right now. Please try again in a minute." };
  }
  return { ok: true, message: SENT };
}

export async function confirmCustomerLinkAction(form: FormData) {
  const info = readCustomerToken(String(form.get("t") ?? ""));
  if (!info) redirect("/account/login?e=expired");
  if (usedCustomerNonces.has(info.nonce)) redirect("/account/login?e=used");
  usedCustomerNonces.add(info.nonce);
  await startCustomerSession(info.email);
  redirect("/account");
}

export async function customerLogoutAction() {
  await endCustomerSession();
  redirect("/account/login");
}
