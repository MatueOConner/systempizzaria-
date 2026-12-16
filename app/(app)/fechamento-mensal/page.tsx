"use client";
import { useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { carregarPeriodo, q } from "@/lib/data";
import { linhasMensais, resultadoPeriodo } from "@/lib/calc";
import { brl, dataBR, limitesMes, MESES } from "@/lib/format";
import { Btn, Card, PeriodoMes, Th, Td, erro } from "@/components/ui";
import Resultado from "@/components/Resultado";
import { exportarExcel } from "@/lib/exportar";

export default function FechamentoMensal() {
  const { empresa } = useEmpresa();
  const h = new Date();
  const [ano, setAno] = useState(h.getFullYear()); const [mes, setMes] = useState(h.getMonth() + 1);
  const [dados, setDados] = useState<any>(null); const [funcs, setFuncs] = useState<any[]>([]);

  useEffect(() => {
    const { ini, fim } = limitesMes(ano, mes);
    (async () => {
      const d = await carregarPeriodo(empresa!.id, ini, fim);
      const todos = await q<any[]>(db().from("funcionarios").select("id,nome,ativo").eq("empresa_id", empresa!.id).order("created_at"));
      // coluna para cada funcionário ativo ou que recebeu algo no mês
      setFuncs(todos.filter((f) => f.ativo || d.pagamentos.some((p) => p.funcionario_id === f.id)));
      setDados(d);
    })().catch(erro);
  }, [empresa, ano, mes]);

  if (!dados) return <p>Carregando…</p>;
  const linhas = linhasMensais(ano, mes, dados, funcs.map((f) => f.id));
  const r = resultadoPeriodo(dados);
  const tot = (k: string) => linhas.reduce((s, l: any) => s + l[k], 0);
  const totPag = (id: string) => linhas.reduce((s, l) => s + l.pag[id], 0);

  function excel() {
    const rows = linhas.map((l) => ({ DATA: dataBR(l.data), DINHEIRO: l.dinheiro / 100, "CARTÃO": l.cartao / 100, PIX: l.pix / 100,
      ...Object.fromEntries(funcs.map((f) => [`PAG. ${f.nome.toUpperCase()}`, l.pag[f.id] / 100])), "SAÍDAS": l.saidas / 100, TOTAL: l.total / 100 }));
    rows.push({ DATA: "TOTAL", DINHEIRO: tot("dinheiro") / 100, "CARTÃO": tot("cartao") / 100, PIX: tot("pix") / 100,
      ...Object.fromEntries(funcs.map((f) => [`PAG. ${f.nome.toUpperCase()}`, totPag(f.id) / 100])), "SAÍDAS": tot("saidas") / 100, TOTAL: tot("total") / 100 } as any);
    exportarExcel(`fechamento-${ano}-${String(mes).padStart(2, "0")}`, rows);
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-end gap-3 no-print">
      <div><h1 className="text-2xl font-bold">Fechamento mensal</h1><p className="text-slate-500 text-sm">{MESES[mes - 1]} de {ano}</p></div>
      <div className="flex gap-2"><PeriodoMes ano={ano} mes={mes} onChange={(a, m) => { setAno(a); setMes(m); }} />
        <Btn v="outline" onClick={excel}>Excel</Btn><Btn v="outline" onClick={() => window.print()}>PDF / Imprimir</Btn></div></div>
    <div className="hidden print:block text-lg font-bold">{empresa!.nome_fantasia || empresa!.razao_social} — Fechamento {MESES[mes - 1]}/{ano}</div>

    <Card><div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr><Th>DATA</Th><Th r>DINHEIRO</Th><Th r>CARTÃO</Th><Th r>PIX</Th>
        {funcs.map((f) => <Th key={f.id} r>PAG. {f.nome.toUpperCase()}</Th>)}<Th r>SAÍDAS</Th><Th r>TOTAL</Th></tr></thead>
      <tbody>{linhas.map((l) => <tr key={l.data} className={l.temFechamento ? "" : "text-slate-300"}>
        <Td>{dataBR(l.data)}</Td><Td r>{brl(l.dinheiro)}</Td><Td r>{brl(l.cartao)}</Td><Td r>{brl(l.pix)}</Td>
        {funcs.map((f) => <Td key={f.id} r>{brl(l.pag[f.id])}</Td>)}<Td r>{brl(l.saidas)}</Td>
        <Td r className={`font-medium ${l.total < 0 ? "text-red-600" : ""}`}>{brl(l.total)}</Td></tr>)}</tbody>
      <tfoot><tr className="font-bold bg-slate-50"><Td>TOTAIS</Td><Td r>{brl(tot("dinheiro"))}</Td><Td r>{brl(tot("cartao"))}</Td><Td r>{brl(tot("pix"))}</Td>
        {funcs.map((f) => <Td key={f.id} r>{brl(totPag(f.id))}</Td>)}<Td r>{brl(tot("saidas"))}</Td><Td r>{brl(tot("total"))}</Td></tr>
        <tr><td colSpan={5 + funcs.length + 1} className="text-right px-3 py-4">
          <span className="text-sm font-semibold text-slate-600 mr-3">FATURAMENTO BRUTO</span>
          <span className="text-3xl font-extrabold text-red-600 tabular-nums">{brl(r.faturamentoBruto)}</span></td></tr></tfoot>
    </table></div></Card>

    <Resultado r={r} />
  </div>;
}
