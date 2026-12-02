import { saveServiceAction } from "@/app/checkout-admin/actions";
import { SubmitButton } from "@/components/forms";

export interface ServiceEditValues {
  loginUrl?: string; username?: string; password?: string; apiKey?: string; notes?: string;
  status: string; renewsOverride: string; computedEnd: string; message: string;
}

const field = "input !py-2 text-sm";

/** Admin form for what a customer sees on a service dashboard. Used on the dashboard itself and on the admin order page. */
export function ServiceEditForm({ orderRef, lineId, returnTo, values, compact = false }: {
  orderRef: string; lineId: string; returnTo: string; values: ServiceEditValues; compact?: boolean;
}) {
  return (
    <form action={saveServiceAction} className="space-y-3">
      <input type="hidden" name="ref" value={orderRef} />
      <input type="hidden" name="line" value={lineId} />
      <input type="hidden" name="return" value={returnTo} />
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Login details (encrypted, only this customer sees them)</p>
      <div className={`grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
        <label className="text-xs">Login page<input name="loginUrl" type="url" defaultValue={values.loginUrl} className={field} placeholder="https://supabase.com/dashboard" /></label>
        <label className="text-xs">Username / email<input name="username" defaultValue={values.username} className={field} autoComplete="off" /></label>
        <label className="text-xs">Password<input name="password" defaultValue={values.password} className={`${field} font-mono`} autoComplete="off" /></label>
        <label className="text-xs">API key / token<input name="apiKey" defaultValue={values.apiKey} className={`${field} font-mono`} autoComplete="off" /></label>
      </div>
      <label className="block text-xs">Instructions / other details<textarea name="notes" defaultValue={values.notes} className={`${field} min-h-16`} placeholder="e.g. project ID, how to sign in, 2FA notes" /></label>

      <p className="pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Service</p>
      <div className={`grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
        <label className="text-xs">Status
          <select name="status" defaultValue={values.status} className={field}>
            <option value="active">Active</option>
            <option value="setting_up">Being set up</option>
            <option value="suspended">Suspended</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label className="text-xs">Renewal date <span className="text-slate-400">(default {values.computedEnd || "none"})</span>
          <input name="renewsAt" type="date" defaultValue={values.renewsOverride ? values.renewsOverride.slice(0, 10) : ""} className={field} />
        </label>
      </div>
      <label className="block text-xs">Message to the customer (shown on their dashboard)<textarea name="message" defaultValue={values.message} className={`${field} min-h-12`} placeholder="e.g. Your project is live. Invite your team from Settings > Team." /></label>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="notify" className="h-4 w-4 accent-brand-700" /> Email the customer to check their dashboard</label>
        <SubmitButton className="btn btn-dark btn-sm" pendingText="Saving…">Save dashboard</SubmitButton>
      </div>
    </form>
  );
}
