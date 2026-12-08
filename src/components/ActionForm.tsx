"use client";
import { useActionState, type ReactNode } from "react";
import type React from "react";
import { useFormStatus } from "react-dom";
import type { State } from "@/app/actions";

type Action = (s: State, f: FormData) => Promise<State>;

export function ActionForm({ action, children, className, hidden, render, onSubmit }: {
  action: Action; onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void; children?: ReactNode; className?: string; hidden?: Record<string, string>;
  render?: (s: State) => ReactNode;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className} onSubmit={onSubmit}>
      {state?.error ? <div className="alert err" role="alert">{state.error}</div> : null}
      {hidden ? Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />) : null}
      {render ? render(state) : children}
    </form>
  );
}

export function Submit({ children, cls = "act", small, name, value }: { children: ReactNode; cls?: string; small?: boolean; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" name={name} value={value} className={`btn ${cls}${small ? " small" : ""}`} disabled={pending}>{pending ? "Working…" : children}</button>;
}
