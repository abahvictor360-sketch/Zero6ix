import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentCustomer } from "@/lib/payfx/customer-auth";
import { Alert } from "@/components/ui";
import { CustomerLoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in to my services", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const ERR: Record<string, string> = {
  expired: "That sign-in link is invalid or has expired. Request a new one.",
  used: "That sign-in link was already used. Request a new one.",
};

export default async function CustomerLogin({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  if (await currentCustomer()) redirect("/account");
  const { e } = await searchParams;
  return (
    <section className="container max-w-md py-14 sm:py-20">
      <div className="card">
        <p className="eyebrow">My services</p>
        <h1 className="mt-4 text-2xl font-bold">Sign in</h1>
        <p className="muted mt-1 text-sm">Enter the email you used when paying. We&apos;ll email you a one-time sign-in link. No password needed.</p>
        {e && ERR[e] && <Alert tone="error" className="mt-4">{ERR[e]}</Alert>}
        <CustomerLoginForm />
      </div>
    </section>
  );
}
