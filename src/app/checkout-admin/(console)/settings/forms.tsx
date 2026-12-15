"use client";
import { useActionState, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { RateInfo } from "@/lib/payfx/settings";
import { ActionForm, FormMessage, SubmitButton } from "@/components/forms";
import { refreshRateAction, saveBankAction, saveGatewaysAction, saveInvoiceLinksAction, saveRateAction, testEmailAction } from "../../actions";

const fmtN = (n: number) => `₦${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export function RateForm({ info }: { info: RateInfo }) {
  const [state, action, pending] = useActionState(saveRateAction, null);
  const [mode, setMode] = useState<RateInfo["mode"]>(info.mode);
  const [markup, setMarkup] = useState(String(info.markup));
  const m = Number(markup);
  const preview = info.market && Number.isFinite(m) ? Math.round(info.market * (1 + m / 100) * 100) / 100 : null;
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <fieldset>
        <legend className="label">How checkout prices US dollars</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["live", "fixed"] as const).map((v) => (
            <label key={v} className="cursor-pointer rounded-2xl border border-slate-200 p-3 text-sm has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50 dark:border-white/10 dark:has-[:checked]:border-lime-400 dark:has-[:checked]:bg-lime-400/10">
              <input type="radio" name="rate_mode" value={v} checked={mode === v} onChange={() => setMode(v)} className="sr-only" />
              <strong className="block">{v === "live" ? "Live rate" : "Fixed rate"}</strong>
              <span className="text-xs text-slate-500">{v === "live" ? "Market rate + your markup, updated every 15 min" : "A rate you set, until you change it"}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={mode === "live" ? "" : "hidden"}>
        <label htmlFor="rate_markup" className="label">Markup on the market rate</label>
        <div className="flex gap-2">
          <input id="rate_markup" name="rate_markup" className="input" inputMode="decimal" value={markup} onChange={(e) => setMarkup(e.target.value)} />
          <span className="grid place-items-center rounded-2xl border border-slate-200 px-3 text-sm font-semibold dark:border-white/10">%</span>
        </div>
        <p className="hint">
          {info.market
            ? <>Market now: {fmtN(info.market)}. With {Number.isFinite(m) ? m : "?"}% markup, checkout charges <strong>{preview ? fmtN(preview) : "?"}</strong> per US$1.</>
            : "The market rate can't be reached right now; the fixed rate below is used until it can."}
        </p>
      </div>

      <div>
        <label htmlFor="usd_rate" className="label">{mode === "live" ? "Backup fixed rate" : "Fixed rate"} (Naira per US$1)</label>
        <div className="flex gap-2">
          <span className="grid place-items-center rounded-2xl border border-slate-200 px-3 text-sm font-semibold dark:border-white/10">₦</span>
          <input id="usd_rate" name="usd_rate" className="input" inputMode="decimal" defaultValue={info.fixed} required />
        </div>
        {mode === "live" && <p className="hint">Used only if the live rate service is down.</p>}
      </div>

      <FormMessage state={state} />
      <SubmitButton className="btn btn-dark" pendingText="Saving…">Save rate settings</SubmitButton>
    </ActionForm>
  );
}

export function RefreshRateButton() {
  const [state, action, pending] = useActionState(refreshRateAction, null);
  return (
    <ActionForm action={() => action()} pending={pending} className="space-y-2">
      <SubmitButton className="btn btn-outline btn-sm" pendingText="Refreshing…"><RefreshCw className="h-4 w-4" /> Refresh market rate now</SubmitButton>
      <FormMessage state={state} />
    </ActionForm>
  );
}

export function TestEmailButton() {
  const [state, action, pending] = useActionState(testEmailAction, null);
  return (
    <ActionForm action={() => action()} pending={pending} className="space-y-2">
      <SubmitButton className="btn btn-outline btn-sm" pendingText="Sending…">Send me a test email</SubmitButton>
      <FormMessage state={state} />
    </ActionForm>
  );
}

export function BankForm({ bank }: { bank: { enabled: boolean; bank: string; accountNumber: string; accountName: string; windowMinutes: number } }) {
  const [state, action, pending] = useActionState(saveBankAction, null);
  const err = (k: string) => state?.fieldErrors?.[k]?.[0];
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <label className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 text-sm dark:border-white/10">
        <input type="checkbox" name="enabled" defaultChecked={bank.enabled} className="h-4 w-4 accent-brand-700" />
        <span><strong className="block">Offer bank transfer at checkout</strong><span className="text-slate-500">Customers transfer, upload a receipt, and you confirm it.</span></span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="bank" className="label">Bank</label>
          <input id="bank" name="bank" className="input" defaultValue={bank.bank} />
          {err("bank") && <p className="field-error">{err("bank")}</p>}
        </div>
        <div>
          <label htmlFor="accountNumber" className="label">Account number</label>
          <input id="accountNumber" name="accountNumber" className="input font-mono" inputMode="numeric" defaultValue={bank.accountNumber} />
          {err("accountNumber") && <p className="field-error">{err("accountNumber")}</p>}
        </div>
        <div>
          <label htmlFor="accountName" className="label">Account name</label>
          <input id="accountName" name="accountName" className="input" defaultValue={bank.accountName} />
          {err("accountName") && <p className="field-error">{err("accountName")}</p>}
        </div>
        <div>
          <label htmlFor="windowMinutes" className="label">Countdown (minutes)</label>
          <input id="windowMinutes" name="windowMinutes" className="input" inputMode="numeric" defaultValue={bank.windowMinutes} />
          {err("windowMinutes") && <p className="field-error">{err("windowMinutes")}</p>}
        </div>
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-dark" pendingText="Saving…">Save bank details</SubmitButton>
    </ActionForm>
  );
}

export function GatewayForm({ gateways }: { gateways: { id: string; name: string; enabled: boolean; configured: boolean; currencies: string[]; keyName: string }[] }) {
  const [state, action, pending] = useActionState(saveGatewaysAction, null);
  return (
    <ActionForm action={action} pending={pending} className="mt-3 space-y-2">
      {gateways.map((g, i) => (
        <label key={g.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 text-sm dark:border-white/10">
          <input type="checkbox" name={g.id} defaultChecked={g.enabled} className="mt-0.5 h-4 w-4 accent-brand-700" />
          <span>
            <strong className="block">{g.name}{i === 0 ? " (preferred)" : ""}</strong>
            <span className="text-slate-500">
              {g.configured ? `Key added · takes ${g.currencies.join(", ")}` : `Key missing: add ${g.keyName} in Vercel`}
            </span>
          </span>
        </label>
      ))}
      <FormMessage state={state} />
      <SubmitButton className="btn btn-dark" pendingText="Saving…">Save gateways</SubmitButton>
    </ActionForm>
  );
}

export function InvoiceLinksForm({ enabled, services }: {
  enabled: boolean;
  services: { id: string; name: string; subtitle?: string; active: boolean; sitePriceUsd: number; url: string; amountUsd?: number }[];
}) {
  const [state, action, pending] = useActionState(saveInvoiceLinksAction, null);
  const err = (k: string) => state?.fieldErrors?.[k]?.[0];
  return (
    <ActionForm action={action} pending={pending} className="mt-3 space-y-3">
      <label className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 text-sm dark:border-white/10">
        <input type="checkbox" name="enabled" defaultChecked={enabled} className="mt-0.5 h-4 w-4 accent-brand-700" />
        <span>
          <strong className="block">Customers pay by invoice link (card gateways off)</strong>
          <span className="text-slate-500">Checkout opens the service&apos;s invoice link. The customer pays there, taps &quot;I&apos;ve paid&quot;, and you approve it on the order. Approving emails a receipt for each service.</span>
        </span>
      </label>
      {services.map((s) => (
        <div key={s.id} className="rounded-2xl border border-slate-200 p-3 dark:border-white/10">
          <p className="text-sm font-semibold">{s.name}{s.subtitle ? <span className="font-normal text-slate-500"> · {s.subtitle}</span> : null}{!s.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600 dark:bg-white/10 dark:text-slate-300">hidden from checkout</span>}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_9rem]">
            <div>
              <input name={`url:${s.id}`} className="input text-xs" defaultValue={s.url} placeholder="https://invoice.stripe.com/i/…" aria-label={`Invoice link for ${s.name}`} />
              {err(`url:${s.id}`) && <p className="field-error">{err(`url:${s.id}`)}</p>}
            </div>
            <div>
              <input name={`amount:${s.id}`} className="input" inputMode="decimal" defaultValue={s.amountUsd ?? ""} placeholder={`US$ ${s.sitePriceUsd.toFixed(2)}`} aria-label={`Amount on the invoice for ${s.name}, US dollars`} />
              {err(`amount:${s.id}`) && <p className="field-error">{err(`amount:${s.id}`)}</p>}
            </div>
          </div>
        </div>
      ))}
      <p className="hint">Amount: what the invoice link charges, in US dollars. Leave it empty to use the site price (shown in grey). Receipts use this amount.</p>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-dark" pendingText="Saving…">Save invoice links</SubmitButton>
    </ActionForm>
  );
}
