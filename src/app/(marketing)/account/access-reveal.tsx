"use client";
import { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";

/** Access details for a service: hidden until the customer taps Show. */
export function AccessReveal({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl border border-brand-200 bg-brand-50 p-3 text-sm dark:border-lime-400/30 dark:bg-lime-400/10">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold"><KeyRound className="h-4 w-4" /> Access details</span>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setShown((v) => !v)} className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold dark:border-white/20 dark:bg-transparent">
            {shown ? <><EyeOff className="h-3.5 w-3.5" /> Hide</> : <><Eye className="h-3.5 w-3.5" /> Show</>}
          </button>
          <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(value); } catch {} setCopied(true); setTimeout(() => setCopied(false), 1800); }}
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold dark:border-white/20 dark:bg-transparent">
            {copied ? <><Check className="h-3.5 w-3.5 text-emerald-600" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
          </button>
        </div>
      </div>
      <pre className={`mt-2 whitespace-pre-wrap break-all font-mono text-xs ${shown ? "" : "select-none blur-sm"}`} aria-hidden={!shown}>{value}</pre>
      <p className="mt-2 text-xs text-slate-500">Keep this private. Don&apos;t share it in chats or screenshots.</p>
    </div>
  );
}
