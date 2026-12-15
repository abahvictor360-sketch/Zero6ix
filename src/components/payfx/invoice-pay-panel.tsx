"use client";
import { useState } from "react";
import { CheckCircle2, ExternalLink, FileUp, Loader2 } from "lucide-react";

export interface InvoicePayLine { id: string; name: string; subtitle?: string; amountLabel: string; url: string }
type Theme = { primary: string; ink: string; soft: string } | null;

/**
 * Pay-by-invoice-link: (1) open the service's invoice link and pay there,
 * (2) tell us you've paid. An admin approves it and the receipts are emailed.
 */
export function InvoicePayPanel({
  orderRef, invoiceNumber, email, lines, reported = false, opened = false, theme = null, step2Only = false,
}: {
  orderRef: string; invoiceNumber: string; email: string; lines: InvoicePayLine[];
  reported?: boolean; opened?: boolean; theme?: Theme; step2Only?: boolean;
}) {
  const [state, setState] = useState<"form" | "sending" | "done">(reported ? "done" : "form");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const primary = theme ? { backgroundColor: theme.primary, color: theme.ink, borderColor: theme.primary } : undefined;

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    if (!file) f.delete("proof");
    if (file && file.size > 5 * 1024 * 1024) { setError("The screenshot is larger than 5 MB."); return; }
    setState("sending");
    try {
      const res = await fetch(`/api/payfx/paid/${encodeURIComponent(orderRef)}`, { method: "POST", body: f });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) { setError(data.error ?? "Something went wrong. Please try again."); setState("form"); return; }
      setMessage(data.message ?? null);
      setState("done");
    } catch {
      setError("Network error. Please try again.");
      setState("form");
    }
  }

  const step = (n: number) => (
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white" style={theme ? { backgroundColor: theme.primary, color: theme.ink } : undefined}>{n}</span>
  );

  return (
    <div className="space-y-5">
      {!step2Only && <div>
        <p className="flex items-center gap-2 font-semibold">{step(1)} Pay the invoice</p>
        {opened && state !== "done" && (
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">The invoice opened in a new tab. Pay it there, then come back here. If it didn&apos;t open, use the button below.</p>
        )}
        <div className="mt-3 grid gap-2">
          {lines.map((l) => (
            <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer"
              className={`btn ${state === "done" ? "btn-outline" : "btn-dark"} btn-lg w-full`} style={state === "done" ? undefined : primary}>
              <ExternalLink className="h-4 w-4" />
              {lines.length > 1 ? `Pay ${l.amountLabel} for ${l.name}` : `Open invoice and pay ${l.amountLabel}`}
            </a>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">You pay by card on the secure invoice page. Invoice {invoiceNumber}.</p>
      </div>}

      <div className={step2Only ? "" : "border-t border-slate-100 pt-5 dark:border-white/10"}>
        <p className="flex items-center gap-2 font-semibold">{step2Only ? null : step(2)} Let us know you&apos;ve paid</p>
        {state === "done" ? (
          <div className="mt-3 flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Thanks, we&apos;ve got your message</p>
              <p className="mt-0.5 text-sm">{message ?? `We're confirming your payment and will email your receipt to ${email} once it's approved.`}</p>
            </div>
          </div>
        ) : (
          <form onSubmit={send} className="mt-3 space-y-3" noValidate>
            <input name="reference" className="input" maxLength={120} placeholder="Payment or receipt number (optional)" aria-label="Payment or receipt number" />
            <textarea name="note" className="input min-h-16" maxLength={500} placeholder="Anything we should know? (optional)" aria-label="Note" />
            <label className="flex cursor-pointer items-center gap-2 rounded-2xl border border-dashed border-slate-300 px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50 dark:border-white/20 dark:text-slate-300 dark:hover:bg-white/5">
              <FileUp className="h-4 w-4 shrink-0" />
              <span className="min-w-0 truncate">{file ? file.name : "Add a screenshot of the payment (optional)"}</span>
              <input name="proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
            <button type="submit" disabled={state === "sending"} className="btn btn-outline btn-lg w-full" style={theme ? { borderColor: theme.primary, color: theme.primary } : undefined}>
              {state === "sending" ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</> : <><CheckCircle2 className="h-4 w-4" /> I&apos;ve paid</>}
            </button>
            <p className="text-xs text-slate-500">We check the payment, then email a receipt for each service to {email}.</p>
          </form>
        )}
      </div>
    </div>
  );
}
