import type { ReactNode } from "react";

/** Marco común de las pantallas de ingreso y cuenta. */
export default function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900/90 backdrop-blur p-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold font-display bg-gradient-to-r from-primary-400 via-accent-500 to-highlight-400 bg-clip-text text-transparent">
            {title}
          </h1>
          {subtitle && <p className="mt-2 text-slate-400 text-sm">{subtitle}</p>}
        </div>
        <div className="mt-8 space-y-4">{children}</div>
        {footer && <div className="mt-8 pt-4 border-t border-slate-800 text-center space-y-2">{footer}</div>}
      </div>
    </div>
  );
}

export const inputClass =
  "w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500/40";

export const primaryButtonClass =
  "w-full px-4 py-3 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-semibold disabled:opacity-60 transition";

export const linkButtonClass = "text-sm text-slate-400 hover:text-slate-200 transition";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm text-slate-300 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}
