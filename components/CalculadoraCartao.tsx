"use client";
import { useState } from "react";
import { MODALIDADES, calcularTaxa, pct, type Modalidade } from "@/lib/taxas";
import { parseBRL, toC } from "@/lib/calc";
import { brl } from "@/lib/format";

/**
 * Calculadora de cartão: escolhe a modalidade, digita o valor da venda e o LÍQUIDO
 * (venda − taxa da maquininha) entra direto no CARTÃO do dia.
 */
export default function CalculadoraCartao({ taxas, entradas, onAdicionar }: {
  taxas: Record<Modalidade, number>;
  entradas: any[];
  onAdicionar: (m: Modalidade, venda: string, ref: string) => Promise<boolean>;
}) {
  const [mod, setMod] = useState<Modalidade>("debito");
  const [txt, setTxt] = useState(""); const [ref, setRef] = useState("");
  const [enviando, setEnviando] = useState(false);
  const venda = parseBRL(txt);
  const c = venda ? calcularTaxa(toC(venda), taxas[mod]) : null;
  const m = MODALIDADES.find((x) => x.id === mod)!;

  async function adicionar(e: any) {
    e.preventDefault();
    if (!venda) return alert("Digite o valor da venda (ex.: 100,00).");
    setEnviando(true);
    const ok = await onAdicionar(mod, venda, ref.trim());
    setEnviando(false);
    if (ok) { setTxt(""); setRef(""); (document.getElementById("calc-valor") as HTMLInputElement)?.focus(); }
  }

  // resumo do dia por modalidade (só lançamentos feitos pela calculadora)
  const doDia = MODALIDADES.map((x) => {
    const l = entradas.filter((e) => e.modalidade === x.id);
    const vendas = l.reduce((s, e) => s + toC(e.valor_bruto), 0), liquido = l.reduce((s, e) => s + toC(e.valor), 0);
    return { ...x, n: l.length, vendas, taxa: vendas - liquido, liquido };
  });
  const T = doDia.reduce((a, x) => ({ n: a.n + x.n, vendas: a.vendas + x.vendas, taxa: a.taxa + x.taxa, liquido: a.liquido + x.liquido }), { n: 0, vendas: 0, taxa: 0, liquido: 0 });

  return <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
    <header className="px-4 py-3 border-b border-slate-200" style={{ background: "var(--pl-cab)" }}>
      <h2 className="font-semibold text-black">CALCULADORA DE CARTÃO</h2>
      <p className="text-xs text-slate-600 mt-0.5">O valor já sem a taxa entra no CARTÃO</p>
    </header>
    <form onSubmit={adicionar} className="p-4 space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {MODALIDADES.map((x) => <button type="button" key={x.id} onClick={() => setMod(x.id)}
          className={`rounded-lg border px-3 py-2 text-left transition ${mod === x.id ? "border-transparent ring-2 ring-offset-0" : "border-slate-300 hover:bg-slate-50"}`}
          style={mod === x.id ? { background: x.tipo === "debito" ? "#0369a1" : "#6d28d9", color: "#fff", ["--tw-ring-color" as any]: x.tipo === "debito" ? "#38bdf8" : "#a78bfa" } : undefined}>
          <div className="font-semibold text-sm">{x.nome}</div>
          <div className={`text-xs ${mod === x.id ? "opacity-90" : "text-slate-500"}`}>taxa {pct(taxas[x.id])}</div>
        </button>)}
      </div>

      <label className="block text-sm"><span className="text-slate-600 mb-1 block">Valor da venda</span>
        <input id="calc-valor" inputMode="decimal" placeholder="0,00" value={txt} onChange={(e) => setTxt(e.target.value)} autoComplete="off"
          className="w-full rounded-lg border border-slate-300 px-3 py-3 text-2xl font-bold tabular-nums text-right focus:outline-none focus:ring-2 focus:ring-slate-400" /></label>
      <input placeholder="Ref. / comanda (opcional)" value={ref} onChange={(e) => setRef(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />

      <div className="rounded-lg border border-slate-300 text-sm tabular-nums overflow-hidden">
        <div className="flex justify-between px-3 py-2"><span>Venda ({m.nome})</span><span>{c ? brl(c.liquido + c.taxa) : "—"}</span></div>
        <div className="flex justify-between px-3 py-2 text-red-600 border-t border-slate-200"><span>− Taxa do banco ({pct(taxas[mod])})</span><span>{c ? brl(c.taxa) : "—"}</span></div>
        <div className="flex justify-between px-3 py-2 font-bold text-base border-t border-slate-200" style={{ background: "var(--pl-total)" }}>
          <span>Entra no cartão</span><span>{c ? brl(c.liquido) : "—"}</span></div>
      </div>

      <button disabled={!venda || enviando} className="w-full rounded-lg bg-slate-900 text-white py-3 font-semibold disabled:opacity-40">
        {enviando ? "Adicionando…" : c ? `+ Adicionar ${brl(c.liquido)} ao cartão` : "+ Adicionar ao cartão"}</button>
      <p className="text-xs text-slate-500 -mt-2">Dica: digite o valor e aperte Enter para lançar mais rápido.</p>
    </form>

    <div className="px-4 pb-4">
      <div className="text-xs font-semibold text-slate-500 uppercase mb-1">Cartão hoje (pela calculadora)</div>
      <table className="w-full text-xs tabular-nums">
        <thead><tr className="text-slate-500"><th className="text-left font-medium py-1">Modalidade</th><th className="text-right font-medium">Vendas</th><th className="text-right font-medium">Taxa</th><th className="text-right font-medium">Líquido</th></tr></thead>
        <tbody>{doDia.filter((x) => x.n).map((x) => <tr key={x.id} className="border-t border-slate-200">
          <td className="py-1">{x.nome} <span className="text-slate-400">({x.n})</span></td><td className="text-right">{brl(x.vendas)}</td>
          <td className="text-right text-red-600">{brl(x.taxa)}</td><td className="text-right">{brl(x.liquido)}</td></tr>)}
          {!T.n && <tr><td colSpan={4} className="py-2 text-slate-400">Nenhuma venda no cartão lançada hoje.</td></tr>}</tbody>
        {T.n > 0 && <tfoot><tr className="border-t-2 border-slate-300 font-bold"><td className="py-1">Total</td><td className="text-right">{brl(T.vendas)}</td>
          <td className="text-right text-red-600">{brl(T.taxa)}</td><td className="text-right">{brl(T.liquido)}</td></tr></tfoot>}
      </table>
    </div>
  </section>;
}
