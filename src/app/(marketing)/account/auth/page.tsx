import type { Metadata } from "next";
import Link from "next/link";
import { readCustomerToken } from "@/lib/payfx/customer-auth";
import { SubmitButton } from "@/components/forms";
import { confirmCustomerLinkAction } from "../actions";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Sign-in needs a button press so email link scanners can't use the one-time link up. */
export default async function CustomerAuth({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t = "" } = await searchParams;
  const info = readCustomerToken(t);
  return (
    <section className="container max-w-md py-14 sm:py-20">
      <div className="card">
        {info ? (
          <>
            <h1 className="text-2xl font-bold">Sign in to my services</h1>
            <p className="muted mt-1 text-sm">Signing in as <strong className="text-slate-900 dark:text-white">{info.email}</strong></p>
            <form action={confirmCustomerLinkAction} className="mt-5">
              <input type="hidden" name="t" value={t} />
              <SubmitButton className="btn btn-dark w-full" pendingText="Signing in…">Continue</SubmitButton>
            </form>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold">Link expired</h1>
            <p className="muted mt-1 text-sm">This sign-in link is invalid or has expired. Links work for 20 minutes.</p>
            <Link href="/account/login" className="btn btn-dark mt-5 w-full">Get a new link</Link>
          </>
        )}
      </div>
    </section>
  );
}
