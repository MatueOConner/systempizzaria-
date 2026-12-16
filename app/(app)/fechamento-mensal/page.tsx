"use client";
import { useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { carregarPeriodo, q } from "@/lib/data";
import { linhasMensais, resultadoPeriodo, toC } from "@/lib/calc";
import { brl, dataBR, limitesMes, MESES } from "@/lib/format";
import { Btn, PeriodoMes, erro } from "@/components/ui";
import Resultado from "@/components/Resultado";
import { exportarExcel } from "@/lib/exportar";

/** Valor no estilo da planilha (contábil): zero aparece como "R$ -". */
const R = (c: number) => (c === 0 ? "R$ -" : brl(c));

export default function FechamentoMensal() {
  const { empresa } = useEmpresa();
  const h = new Date();
  const [ano, setAno] = useState(h.getFullYear()); const [mes, setMes] = useState(h.getMonth() + 1);
  const [dados, setDados] = useState<any>(null); const [funcs, setFuncs] = useState<any[]>([]);
  const [cats, setCats] = useState<Record<string, string>>({});
  const [todosDias, setTodosDias] = useState(false);
  const [detalhes, setDetalhes] = useState(false);

  useEffect(() => {
    const { ini, fim } = limitesMes(ano, mes);
    setDados(null);
    (async () => {
      const d = await carregarPeriodo(empresa!.id, ini, fim);
      const todos = await q<any[]>(db().from("funcionarios").select("id,nome,ativo").eq("empresa_id", empresa!.id).order("created_at"));
      // coluna para cada funcionário que recebeu algo no mês (ou ativo, se o mês ainda não tem pagamentos)
      const comPag = todos.filter((f) => d.pagamentos.some((p) => p.funcionario_id === f.id));
      setFuncs(comPag.length ? comPag : todos.filter((f) => f.ativo));
      const cs = await q<any[]>(db().from("categorias").select("id,nome").eq("empresa_id", empresa!.id));
      setCats(Object.fromEntries(cs.map((c) => [c.id, c.nome])));
      setDados(d);
    })().catch(erro);
  }, [empresa, ano, mes]);

  const cabecalho = <div className="flex flex-wrap justify-between items-end gap-3 no-print">
    <div><h1 className="text-2xl font-bold">Fechamento mensal</h1><p className="text-slate-500 text-sm">{MESES[mes - 1]} de {ano}</p></div>
    <div className="flex gap-2 flex-wrap"><PeriodoMes ano={ano} mes={mes} onChange={(a, m) => { setAno(a); setMes(m); }} />
      {dados && <><Btn v="outline" onClick={excel}>Excel</Btn><Btn v="outline" onClick={() => window.print()}>PDF / Imprimir</Btn></>}</div></div>;
  if (!dados) return <div className="space-y-6">{cabecalho}<p className="text-slate-500">Carregando…</p></div>;

  const todas = linhasMensais(ano, mes, dados, funcs.map((f) => f.id));
  const comLanc = todas.filter((l) => l.temFechamento || Object.values(l.pag).some((v) => v > 0));
  const linhas = todosDias ? todas : comLanc;
  const r = resultadoPeriodo(dados);
  const tot = (k: string) => todas.reduce((s, l: any) => s + l[k], 0);
  const totPag = (id: string) => todas.reduce((s, l) => s + l.pag[id], 0);
  const vinculadas = new Set(dados.saidas.map((s: any) => s.conta_pagar_id).filter(Boolean));
  const contasPagas = dados.contasPagas.filter((c: any) => !vinculadas.has(c.id));
  const nomeMes = `${MESES[mes - 1]}/${ano}`;

  function excel() {
    const rows: any[] = linhas.map((l) => ({ DATA: dataBR(l.data), DINHEIRO: l.dinheiro / 100, "CARTÃO": l.cartao / 100, PIX: l.pix / 100,
      ...Object.fromEntries(funcs.map((f) => [`PAG. ${f.nome.toUpperCase()}`, l.pag[f.id] / 100])), "SAÍDAS": l.saidas / 100, TOTAL: l.total / 100 }));
    rows.push({ DATA: "TOTAIS", DINHEIRO: tot("dinheiro") / 100, "CARTÃO": tot("cartao") / 100, PIX: tot("pix") / 100,
      ...Object.fromEntries(funcs.map((f) => [`PAG. ${f.nome.toUpperCase()}`, totPag(f.id) / 100])), "SAÍDAS": tot("saidas") / 100, TOTAL: tot("total") / 100 });
    rows.push({}, ...contasPagas.map((c: any) => ({ DATA: "CONTA", DINHEIRO: c.nome, "CARTÃO": toC(c.valor) / 100 })));
    rows.push({}, { DATA: "FATURAMENTO BRUTO", DINHEIRO: r.faturamentoBruto / 100 }, { DATA: "RESULTADO", DINHEIRO: r.realizado / 100 });
    exportarExcel(`fechamento-${ano}-${String(mes).padStart(2, "0")}`, rows, nomeMes);
  }

  return <div className="space-y-6">
    {cabecalho}
    <div className="hidden print:block text-lg font-bold">{empresa!.nome_fantasia || empresa!.razao_social} — Fechamento {nomeMes}</div>

    {/* ---------- TABELA DOS DIAS (igual à planilha) ---------- */}
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 no-print">
        <h2 className="font-semibold">Movimento dos dias — {comLanc.length} dia(s) com lançamento</h2>
        <label className="text-sm text-slate-600 flex items-center gap-2"><input type="checkbox" checked={todosDias} onChange={(e) => setTodosDias(e.target.checked)} /> Mostrar dias sem lançamento</label>
      </div>
      {!comLanc.length && !todosDias ? <p className="text-slate-500 text-sm py-6 text-center">Nenhum lançamento em {nomeMes}. Use as setas ‹ › para ver outros meses.</p> :
      <div className="overflow-auto"><table className="planilha w-full text-sm">
        <thead><tr><th>DATA</th><th>DINHEIRO</th><th>CARTÃO</th><th>PIX</th>
          {funcs.map((f) => <th key={f.id}>PAG. {f.nome.toUpperCase()}</th>)}<th>SAÍDAS</th><th>TOTAL</th></tr></thead>
        <tbody>{linhas.map((l) => <tr key={l.data}>
          <td className="data">{dataBR(l.data)}</td>
          <td className={`v ${l.dinheiro ? "" : "zero"}`}>{R(l.dinheiro)}</td>
          <td className={`v ${l.cartao ? "" : "zero"}`}>{R(l.cartao)}</td>
          <td className={`v ${l.pix ? "" : "zero"}`}>{R(l.pix)}</td>
          {funcs.map((f) => <td key={f.id} className="joao">{l.pag[f.id] ? brl(l.pag[f.id]) : ""}</td>)}
          <td className="saida">{R(l.saidas)}</td>
          <td className={`total ${l.total < 0 ? "text-red-600" : ""}`}>{R(l.total)}</td></tr>)}</tbody>
        <tfoot><tr><td>TOTAIS</td><td>{brl(tot("dinheiro"))}</td><td>{brl(tot("cartao"))}</td><td>{brl(tot("pix"))}</td>
          {funcs.map((f) => <td key={f.id}>{brl(totPag(f.id))}</td>)}<td>{brl(tot("saidas"))}</td><td>{brl(tot("total"))}</td></tr></tfoot>
      </table></div>}
    </section>

    <div className="grid lg:grid-cols-5 gap-4">
      {/* ---------- CONTAS DO MÊS (como o bloco de baixo da planilha) ---------- */}
      <section className="lg:col-span-3 bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <h2 className="font-semibold mb-3">Contas do mês</h2>
        {!contasPagas.length && !dados.contasPendentes.length && !r.totalFuncionarios ? <p className="text-sm text-slate-500">Nenhuma conta neste mês.</p> :
        <table className="planilha w-full text-sm">
          <thead><tr><th className="text-left">CONTA</th><th>CATEGORIA</th><th>DATA</th><th>VALOR</th></tr></thead>
          <tbody>
            {contasPagas.map((c: any) => <tr key={c.id}><td className="conta-nome">{c.nome}</td><td className="text-center text-slate-600">{cats[c.categoria_id] ?? ""}</td>
              <td className="text-center">{dataBR(c.data_pagamento)}</td><td className="conta-valor">{brl(toC(c.valor))}</td></tr>)}
            {funcs.filter((f) => totPag(f.id) > 0).map((f) => <tr key={f.id}><td className="conta-nome">PAGAMENTOS — {f.nome}</td><td className="text-center text-slate-600">Funcionário</td>
              <td className="text-center">no mês</td><td className="conta-valor" style={{ background: "var(--pl-joao)" }}>{brl(totPag(f.id))}</td></tr>)}
            {dados.contasPendentes.map((c: any) => <tr key={c.id} className="opacity-70"><td className="conta-nome">{c.nome} <span className="text-xs font-normal text-amber-700">(pendente)</span></td>
              <td className="text-center text-slate-600">{cats[c.categoria_id] ?? ""}</td><td className="text-center">vence {dataBR(c.vencimento)}</td><td className="text-right">{brl(toC(c.valor))}</td></tr>)}
          </tbody>
          <tfoot><tr><td>TOTAL PAGO</td><td></td><td></td><td>{brl(r.totalContasPagas + r.totalFuncionarios)}</td></tr></tfoot>
        </table>}
        {r.contasJaNasSaidas > 0 && <p className="text-xs text-amber-700 mt-2">+ {brl(r.contasJaNasSaidas)} em contas pagas pelo caixa que já estão nas SAÍDAS dos dias (não são descontadas de novo).</p>}
      </section>

      {/* ---------- RESULTADO (caixa preta) e FATURAMENTO BRUTO (caixa vermelha) ---------- */}
      <section className="lg:col-span-2 space-y-3">
        <div className="caixa-bruto rounded-xl p-5 text-right">
          <div className="text-sm font-semibold tracking-wide">FATURAMENTO BRUTO</div>
          <div className="text-4xl font-extrabold tabular-nums">{brl(r.faturamentoBruto)}</div>
          <div className="text-xs opacity-80 mt-1">Dinheiro + Cartão + Pix, sem descontar nada</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm tabular-nums space-y-1">
          <div className="flex justify-between"><span>Faturamento bruto</span><span>{brl(r.faturamentoBruto)}</span></div>
          <div className="flex justify-between" style={{ color: "#9a6b00" }}><span>− Saídas dos dias</span><span>{brl(r.totalSaidas)}</span></div>
          <div className="flex justify-between" style={{ color: "#9a6b00" }}><span>− Pagamentos de funcionários</span><span>{brl(r.totalFuncionarios)}</span></div>
          <div className="flex justify-between text-red-600"><span>− Contas pagas</span><span>{brl(r.totalContasPagas)}</span></div>
        </div>
        <div className="caixa-preta rounded-xl p-5 text-right">
          <div className="text-sm font-semibold tracking-wide">RESULTADO DO MÊS</div>
          <div className={`text-4xl font-extrabold tabular-nums ${r.realizado < 0 ? "text-red-400" : ""}`}>{brl(r.realizado)}</div>
          {r.totalContasPendentes > 0 && <div className="text-xs opacity-80 mt-1">Com as contas pendentes ({brl(r.totalContasPendentes)}): {brl(r.projetado)}</div>}
        </div>
      </section>
    </div>

    <div className="no-print">
      <button onClick={() => setDetalhes(!detalhes)} className="text-sm text-slate-500 underline">{detalhes ? "Ocultar" : "Ver"} detalhes: dinheiro no caixa × no banco</button>
      {detalhes && <div className="mt-3"><Resultado r={r} /></div>}
    </div>
  </div>;
}
