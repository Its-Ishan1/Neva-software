'use client';
import { createContext, startTransition, useActionState, useContext, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import type { ActionResult } from '@/lib/result';
import type { Opt } from '@/lib/constants';

const Ctx = createContext<Record<string, string>>({});
const PendingCtx = createContext(false);
const IdCtx = createContext('');
type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;

/**
 * Submits programmatically (not via the form `action` prop) so React 19 does NOT auto-reset the inputs after a
 * failed validation. Inputs are cleared only on success when resetOnSuccess is set.
 */
export function ActionForm({ action, children, className = '', resetOnSuccess = false, idPrefix = '' }: { action: Action; children: ReactNode; className?: string; resetOnSuccess?: boolean; idPrefix?: string }) {
  const [resetKey, setResetKey] = useState(0);
  const [state, formAction, pending] = useActionState(async (p: ActionResult | null, fd: FormData) => {
    const r = await action(p, fd);
    if (r.ok && resetOnSuccess) setResetKey((k) => k + 1);
    return r;
  }, null);
  const errs = state && !state.ok ? state.fieldErrors ?? {} : {};
  return (
    <form key={resetKey} className={className} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => formAction(fd)); }}>
      <div className="col-span-full empty:hidden">
        {state && !state.ok && <p role="alert" className="mb-3 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
        {state?.ok && state.message && <p role="status" className="mb-3 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">{state.message}</p>}
      </div>
      <PendingCtx.Provider value={pending}><IdCtx.Provider value={idPrefix}><Ctx.Provider value={errs}>{children}</Ctx.Provider></IdCtx.Provider></PendingCtx.Provider>
    </form>
  );
}

export function Submit({ children, confirm, variant = 'primary', className = '' }: { children: ReactNode; confirm?: string; variant?: 'primary' | 'ghost' | 'danger'; className?: string }) {
  const { pending: p1 } = useFormStatus(); const p2 = useContext(PendingCtx); const pending = p1 || p2;
  return (
    <button type="submit" disabled={pending} className={`${{ primary: 'btn-primary', ghost: 'btn-ghost', danger: 'btn-danger' }[variant]} ${className}`}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {pending ? 'Working…' : children}
    </button>
  );
}

type FieldProps = { name: string; label: string; type?: 'text' | 'password' | 'email' | 'tel' | 'date' | 'number' | 'textarea' | 'select' | 'checkbox'; options?: Opt[]; blank?: string;
  defaultValue?: string | number | boolean | null; required?: boolean; placeholder?: string; hint?: string; inputMode?: 'decimal' | 'numeric'; className?: string };
export function Field({ name, label, type = 'text', options, blank, defaultValue, required, placeholder, hint, inputMode, className = '' }: FieldProps) {
  const err = useContext(Ctx)[name]; const prefix = useContext(IdCtx); const id = `f-${prefix ? prefix + '-' : ''}${name}`; const dv = defaultValue ?? '';
  const common = { id, name, required, 'aria-invalid': !!err, 'aria-describedby': err ? id + '-e' : hint ? id + '-h' : undefined } as const;
  return (
    <div className={className}>
      {type === 'checkbox' ? (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...common} defaultChecked={!!defaultValue} className="h-4 w-4 accent-brand" />{label}</label>
      ) : (
        <>
          <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}{required && <span className="text-bad" aria-hidden> *</span>}</label>
          {type === 'textarea' ? <textarea {...common} defaultValue={String(dv)} rows={3} placeholder={placeholder} className="input" />
            : type === 'select' ? (
              <select {...common} defaultValue={String(dv)} className="input">
                {blank !== undefined && <option value="">{blank}</option>}
                {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>)
            : <input {...common} type={type} defaultValue={String(dv)} placeholder={placeholder} inputMode={inputMode} className="input" />}
        </>
      )}
      {hint && !err && <p id={id + '-h'} className="mt-1 text-xs text-mute">{hint}</p>}
      {err && <p id={id + '-e'} className="mt-1 text-xs text-bad">{err}</p>}
    </div>
  );
}
