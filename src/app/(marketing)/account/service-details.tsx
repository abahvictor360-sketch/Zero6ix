"use client";
import { useState } from "react";
import { Check, Copy, ExternalLink, Eye, EyeOff } from "lucide-react";

function CopyBtn({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label="Copy" onClick={async () => { try { await navigator.clipboard.writeText(value); } catch {} setDone(true); setTimeout(() => setDone(false), 1600); }}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-50 dark:border-white/20 dark:hover:bg-white/5">
      {done ? <><Check className="h-3.5 w-3.5 text-emerald-600" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
    </button>
  );
}

function Field({ label, value, secret = false, mono = false }: { label: string; value: string; secret?: boolean; mono?: boolean }) {
  const [shown, setShown] = useState(!secret);
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{label}</p>
        <p className={`break-all text-sm font-medium ${mono || secret ? "font-mono" : ""}`}>{shown ? value : "•".repeat(Math.min(14, value.length))}</p>
      </div>
      <div className="flex shrink-0 gap-1.5">
        {secret && (
          <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Hide" : "Show"}
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-50 dark:border-white/20 dark:hover:bg-white/5">
            {shown ? <><EyeOff className="h-3.5 w-3.5" /> Hide</> : <><Eye className="h-3.5 w-3.5" /> Show</>}
          </button>
        )}
        <CopyBtn value={value} />
      </div>
    </div>
  );
}

/** Login details the admin provided for a service. */
export function ServiceDetailsView({ details, name }: { details: { loginUrl?: string; username?: string; password?: string; apiKey?: string; notes?: string }; name: string }) {
  return (
    <div>
      <div className="divide-y divide-slate-100 dark:divide-white/10">
        {details.loginUrl && <Field label="Login page" value={details.loginUrl} mono />}
        {details.username && <Field label="Username / email" value={details.username} />}
        {details.password && <Field label="Password" value={details.password} secret />}
        {details.apiKey && <Field label="API key" value={details.apiKey} secret />}
      </div>
      {details.notes && <p className="mt-2 whitespace-pre-wrap rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5">{details.notes}</p>}
      {details.loginUrl && (
        <a href={details.loginUrl} target="_blank" rel="noreferrer noopener" className="btn btn-dark btn-sm mt-3"><ExternalLink className="h-4 w-4" /> Open {name} login page</a>
      )}
      <p className="mt-3 text-xs text-slate-500">Keep these private. Don&apos;t share them in chats or screenshots. If you change your password on {name}, you don&apos;t need to tell us.</p>
    </div>
  );
}
