import { Check } from "lucide-react";

/**
 * The four steps a customer goes through, with the current one highlighted.
 * stage: 1 = not paid yet, 2 = paid (we're setting it up), 4 = login details ready.
 */
export function HowItWorks({ email, stage, siteHost }: { email: string; stage: 1 | 2 | 4; siteHost: string }) {
  const steps = [
    {
      title: "Make your payment",
      body: "Pay this invoice with Flutterwave (card, bank transfer or USSD) or by direct transfer to our bank account. You can use the buttons on this page.",
    },
    {
      title: "We pay for and set up your services",
      body: <>Once your payment is confirmed, we pay for each service and register it with your email address, <strong className="[overflow-wrap:anywhere]">{email}</strong>. This is usually done within 24 hours on business days.</>,
    },
    {
      title: "You get a receipt for each service",
      body: "We email you a receipt for every service you paid for, with that service's logo, amount, receipt number and date.",
    },
    {
      title: "Sign in to get your login details",
      body: <>Go to <strong>{siteHost}/account</strong> and enter <strong className="[overflow-wrap:anywhere]">{email}</strong>. We email you a one-time sign-in link (no password). Each service has its own dashboard with your login details, renewal date and receipts.</>,
    },
  ];
  const state = (i: number) => (i + 1 < stage ? "done" : i + 1 === stage || (stage === 2 && i === 2) ? "now" : "next");
  return (
    <section aria-labelledby="how-it-works" className="rounded-2xl border border-slate-200 p-4 dark:border-white/10">
      <h2 id="how-it-works" className="font-semibold">How it works</h2>
      <ol className="mt-3 space-y-3">
        {steps.map((s, i) => {
          const st = state(i);
          return (
            <li key={i} className="flex gap-3">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                st === "done" ? "bg-emerald-600 text-white" : st === "now" ? "bg-brand-900 text-lime-400 dark:bg-lime-400 dark:text-brand-950" : "bg-slate-100 text-slate-500 dark:bg-white/10"
              }`}>
                {st === "done" ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <div className="min-w-0 text-sm">
                <p className={`font-semibold ${st === "next" ? "text-slate-500" : ""}`}>{s.title}{st === "now" && <span className="ml-2 rounded-full bg-lime-400/20 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-lime-300">{stage === 1 ? "You are here" : "In progress"}</span>}</p>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">{s.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-slate-500">Use the same email address ({email}) to sign in. If you need the services on a different email, contact us before paying.</p>
    </section>
  );
}
