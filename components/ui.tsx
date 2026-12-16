"use client";
import { useState, type ReactNode } from "react";
import { brl } from "@/lib/format";
import { parseBRL, fromC, toC } from "@/lib/calc";

/** cor = fundo do título (ex.: "var(--pl-cab)" para seguir as cores da planilha) */
export const Card = ({ title, children, right, className = "", cor }: { title?: ReactNode; children: ReactNode; right?: ReactNode; className?: string; cor?: string }) => (
  <section className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden ${className}`}>
    {title && <header className="flex items-center justify-between px-4 py-3 border-b border-slate-200" style={cor ? { background: cor } : undefined}><h2 className={`font-semibold ${cor ? "text-black" : "text-slate-800"}`}>{title}</h2>{right}</header>}
    <div className="p-4">{children}</div>
  </section>
);

export const Btn = ({ v = "primary", className = "", ...p }: any) => (
  <button {...p} className={`px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50 transition ${
    v === "primary" ? "bg-slate-900 text-white hover:bg-slate-700" : v === "danger" ? "text-red-600 hover:bg-red-50" : v === "ghost" ? "text-slate-600 hover:bg-slate-100" : "border border-slate-300 hover:bg-slate-50"} ${className}`} />
);

export const Input = ({ label, className = "", ...p }: any) => (
  <label className={`block text-sm ${className}`}>{label && <span className="text-slate-600 mb-1 block">{label}</span>}
    <input {...p} className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-400" /></label>
);
export const Select = ({ label, children, className = "", ...p }: any) => (
  <label className={`block text-sm ${className}`}>{label && <span className="text-slate-600 mb-1 block">{label}</span>}
    <select {...p} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">{children}</select></label>
);

/** Campo de valor em reais. value/onChange em string decimal "1234.56". */
export function Money({ label, value, onChange, className = "", autoFocus }: { label?: string; value: string; onChange: (v: string) => void; className?: string; autoFocus?: boolean }) {
  const [txt, setTxt] = useState(value ? fromC(toC(value)).replace(".", ",") : "");
  return <Input label={label} className={className} inputMode="decimal" placeholder="0,00" value={txt} autoFocus={autoFocus}
    onChange={(e: any) => { setTxt(e.target.value); onChange(parseBRL(e.target.value) ?? ""); }} />;
}

export const Kpi = ({ label, value, tone = "default", sub }: { label: string; value: number; tone?: "default" | "red" | "green" | "amber"; sub?: string }) => (
  <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
    <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
    <div className={`text-2xl font-bold mt-1 tabular-nums ${tone === "red" ? "text-red-600" : tone === "green" ? (value < 0 ? "text-red-600" : "text-emerald-600") : tone === "amber" ? "text-amber-600" : "text-slate-900"}`}>{brl(value)}</div>
    {sub && <div className="text-xs text-slate-400 mt-1">{sub}</div>}
  </div>
);

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  if (!open) return null;
  return <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 no-print" onClick={onClose}>
    <div className="bg-white rounded-xl w-full max-w-lg max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
      <header className="px-5 py-3 border-b flex justify-between items-center"><h3 className="font-semibold">{title}</h3><button onClick={onClose} className="text-slate-400 text-xl">×</button></header>
      <div className="p-5">{children}</div></div></div>;
}

export function PeriodoMes({ ano, mes, onChange }: { ano: number; mes: number; onChange: (a: number, m: number) => void }) {
  const anos = Array.from({ length: 8 }, (_, i) => new Date().getFullYear() + 1 - i);
  const M = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
  const mover = (d: number) => { const t = new Date(ano, mes - 1 + d, 1); onChange(t.getFullYear(), t.getMonth() + 1); };
  return <div className="flex items-center gap-2">
    <Btn v="outline" onClick={() => mover(-1)}>‹</Btn>
    <select className="border rounded-lg px-2 py-2 text-sm" value={mes} onChange={(e) => onChange(ano, +e.target.value)}>{M.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}</select>
    <select className="border rounded-lg px-2 py-2 text-sm" value={ano} onChange={(e) => onChange(+e.target.value, mes)}>{anos.map((a) => <option key={a}>{a}</option>)}</select>
    <Btn v="outline" onClick={() => mover(1)}>›</Btn></div>;
}

export const Th = ({ children, r }: { children?: ReactNode; r?: boolean }) => <th className={`px-3 py-2 text-xs font-semibold uppercase text-slate-500 bg-slate-50 ${r ? "text-right" : "text-left"}`}>{children}</th>;
export const Td = ({ children, r, className = "" }: { children?: ReactNode; r?: boolean; className?: string }) => <td className={`px-3 py-2 border-t border-slate-100 ${r ? "text-right tabular-nums" : ""} ${className}`}>{children}</td>;

export function erro(e: any) { alert("Erro: " + (e?.message ?? e)); }
