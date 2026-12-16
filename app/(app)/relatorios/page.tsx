"use client";
import { useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { carregarPeriodo, q } from "@/lib/data";
import { resultadoPeriodo, resumoDiario, toC } from "@/lib/calc";
import { brl, dataBR, MESES, ORIGENS } from "@/lib/format";
import { exportarExcel } from "@/lib/exportar";
import { Btn, Card, Input, Select, Th, Td, erro } from "@/components/ui";

const TIPOS: Record<string, string> = {
  fat_diario: "Faturamento diário", fat_mensal: "Faturamento mensal", comparativo: "Comparativo entre meses",
  despesas: "Total de despesas", funcionarios: "Pagamentos de funcionários", pagas: "Contas pagas",
  pendentes: "Contas pendentes", resultado: "Resultado financeiro", historico: "Histórico completo",
};
type Col = { k: string; l: string; money?: boolean };

export default function Relatorios() {
  const { empresa } = useEmpresa();
  const h = new Date(); const pad = (n: number) => String(n).padStart(2, "0");
  const [empresas, setEmpresas] = useState<any[]>([]);
  const [f, setF] = useState({ tipo: "fat_diario", empresa: empresa!.id, ini: `${h.getFullYear()}-${pad(h.getMonth() + 1)}-01`, fim: `${h.getFullYear()}-${pad(h.getMonth() + 1)}-${new Date(h.getFullYear(), h.getMonth() + 1, 0).getDate()}`, categoria: "", funcionario: "" });
  const [cats, setCats] = useState<any[]>([]); const [funcs, setFuncs] = useState<any[]>([]);
  const [res, setRes] = useState<{ cols: Col[]; rows: any[]; total?: any } | null>(null);
  const [load, setLoad] = useState(false);

  useEffect(() => { db().from("empresas").select("id,razao_social,nome_fantasia").then(({ data }) => setEmpresas(data ?? [])); }, []);
  useEffect(() => {
    db().from("categorias").select("*").eq("empresa_id", f.empresa).order("nome").then(({ data }) => setCats(data ?? []));
    db().from("funcionarios").select("*").eq("empresa_id", f.empresa).order("nome").then(({ data }) => setFuncs(data ?? []));
  }, [f.empresa]);
  const atalhoMes = (a: number, m: number) => setF({ ...f, ini: `${a}-${pad(m)}-01`, fim: `${a}-${pad(m)}-${new Date(a, m, 0).getDate()}` });
  const atalhoAno = (a: number) => setF({ ...f, ini: `${a}-01-01`, fim: `${a}-12-31` });

  function mesesEntre(ini: string, fim: string) {
    const out: [number, number][] = []; let a = +ini.slice(0, 4), m = +ini.slice(5, 7);
    while (a < +fim.slice(0, 4) || (a === +fim.slice(0, 4) && m <= +fim.slice(5, 7))) { out.push([a, m]); m++; if (m > 12) { m = 1; a++; } }
    return out;
  }

  async function gerar() {
    setLoad(true);
    try {
      const E = f.empresa, s = db();
      const nomeCat = (id: string) => cats.find((c) => c.id === id)?.nome ?? "";
      const nomeFunc = (id: string) => funcs.find((c) => c.id === id)?.nome ?? "";
      let out: { cols: Col[]; rows: any[] };
      if (f.tipo === "fat_diario") {
        const d = await carregarPeriodo(E, f.ini, f.fim);
        const rows = d.fechamentos.map((x) => { const r = resumoDiario(d.entradas.filter((e) => e.fechamento_id === x.id), d.saidas.filter((e) => e.fechamento_id === x.id));
          return { data: dataBR(x.data), dinheiro: r.dinheiro, debito: r.debito, credito: r.credito, naosep: r.cartaoNaoSeparado, pix: r.pix, total: r.totalEntradas, saidas: r.totalSaidas, resultado: r.resultado }; });
        out = { cols: [{ k: "data", l: "Data" }, { k: "dinheiro", l: "Dinheiro", money: true }, { k: "debito", l: "Débito", money: true }, { k: "credito", l: "Crédito", money: true }, { k: "naosep", l: "Cartão (não sep.)", money: true }, { k: "pix", l: "Pix", money: true }, { k: "total", l: "Faturamento", money: true }, { k: "saidas", l: "Saídas", money: true }, { k: "resultado", l: "Resultado", money: true }], rows };
      } else if (["fat_mensal", "comparativo", "resultado"].includes(f.tipo)) {
        const ms = mesesEntre(f.ini, f.fim);
        const rs = await Promise.all(ms.map(async ([a, m]) => { const fim = `${a}-${pad(m)}-${new Date(a, m, 0).getDate()}`; return [a, m, resultadoPeriodo(await carregarPeriodo(E, `${a}-${pad(m)}-01`, fim))] as const; }));
        if (f.tipo === "resultado") out = { cols: [{ k: "mes", l: "Mês" }, { k: "bruto", l: "Fat. bruto", money: true }, { k: "saidas", l: "Saídas diárias", money: true }, { k: "func", l: "Funcionários", money: true }, { k: "contas", l: "Contas pagas", money: true }, { k: "real", l: "Realizado", money: true }, { k: "pend", l: "Pendentes", money: true }, { k: "proj", l: "Projetado", money: true }],
          rows: rs.map(([a, m, r]) => ({ mes: `${MESES[m - 1]}/${a}`, bruto: r.faturamentoBruto, saidas: r.totalSaidas, func: r.totalFuncionarios, contas: r.totalContasPagas, real: r.realizado, pend: r.totalContasPendentes, proj: r.projetado })) };
        else out = { cols: [{ k: "mes", l: "Mês" }, { k: "dinheiro", l: "Dinheiro", money: true }, { k: "cartao", l: "Cartão", money: true }, { k: "pix", l: "Pix", money: true }, { k: "bruto", l: "Fat. bruto", money: true },
            ...(f.tipo === "comparativo" ? [{ k: "var", l: "Variação vs mês anterior" }, { k: "real", l: "Resultado", money: true }] : [])],
          rows: rs.map(([a, m, r], i) => { const ant = i ? rs[i - 1][2].faturamentoBruto : 0;
            return { mes: `${MESES[m - 1]}/${a}`, dinheiro: r.dinheiro, cartao: r.cartao, pix: r.pix, bruto: r.faturamentoBruto, real: r.realizado,
              var: i && ant ? `${(((r.faturamentoBruto - ant) / ant) * 100).toFixed(1).replace(".", ",")}%` : "–" }; }) };
      } else if (f.tipo === "funcionarios") {
        let qq = s.from("pagamentos_funcionarios").select("*").eq("empresa_id", E).gte("data", f.ini).lte("data", f.fim).order("data");
        if (f.funcionario) qq = qq.eq("funcionario_id", f.funcionario);
        const l = await q<any[]>(qq);
        out = { cols: [{ k: "data", l: "Data" }, { k: "func", l: "Funcionário" }, { k: "desc", l: "Descrição" }, { k: "forma", l: "Forma" }, { k: "origem", l: "Origem" }, { k: "valor", l: "Valor", money: true }],
          rows: l.map((p) => ({ data: dataBR(p.data), func: nomeFunc(p.funcionario_id), desc: p.descricao, forma: p.forma_pagamento, origem: ORIGENS[p.origem], valor: toC(p.valor) })) };
      } else if (f.tipo === "pagas" || f.tipo === "pendentes") {
        let qq = s.from("contas_pagar").select("*").eq("empresa_id", E).eq("status", f.tipo === "pagas" ? "pago" : "pendente")
          .gte(f.tipo === "pagas" ? "data_pagamento" : "vencimento", f.ini).lte(f.tipo === "pagas" ? "data_pagamento" : "vencimento", f.fim).order("vencimento");
        if (f.categoria) qq = qq.eq("categoria_id", f.categoria);
        const l = await q<any[]>(qq);
        out = { cols: [{ k: "nome", l: "Conta" }, { k: "cat", l: "Categoria" }, { k: "venc", l: "Vencimento" }, { k: "pag", l: "Pagamento" }, { k: "origem", l: "Origem" }, { k: "valor", l: "Valor", money: true }],
          rows: l.map((c) => ({ nome: c.nome, cat: nomeCat(c.categoria_id), venc: dataBR(c.vencimento), pag: dataBR(c.data_pagamento), origem: ORIGENS[c.origem] ?? "", valor: toC(c.valor) })) };
      } else {
        // despesas e histórico completo: tudo que entrou/saiu no período
        const d = await carregarPeriodo(E, f.ini, f.fim);
        const dataF = new Map(d.fechamentos.map((x) => [x.id, x.data]));
        const contas = await q<any[]>(s.from("contas_pagar").select("*").eq("empresa_id", E).eq("status", "pago").gte("data_pagamento", f.ini).lte("data_pagamento", f.fim));
        const pags = await q<any[]>(s.from("pagamentos_funcionarios").select("*").eq("empresa_id", E).gte("data", f.ini).lte("data", f.fim));
        const vinc = new Set(d.saidas.map((x: any) => x.conta_pagar_id).filter(Boolean));
        let rows: any[] = [
          ...d.saidas.map((x: any) => ({ iso: dataF.get(x.fechamento_id), tipo: "Saída diária", desc: x.descricao, cat: nomeCat(x.categoria_id), catId: x.categoria_id, origem: ORIGENS[x.origem] ?? "", valor: -toC(x.valor) })),
          ...pags.filter((p) => !f.funcionario || p.funcionario_id === f.funcionario).map((p) => ({ iso: p.data, tipo: "Funcionário", desc: `${nomeFunc(p.funcionario_id)} ${p.descricao ?? ""}`, cat: "Funcionários", origem: ORIGENS[p.origem], valor: -toC(p.valor) })),
          ...contas.filter((c) => !vinc.has(c.id)).map((c) => ({ iso: c.data_pagamento, tipo: "Conta paga", desc: c.nome, cat: nomeCat(c.categoria_id), catId: c.categoria_id, origem: ORIGENS[c.origem] ?? "", valor: -toC(c.valor) })),
        ];
        if (f.tipo === "historico") rows.push(...d.entradas.map((e: any) => ({ iso: dataF.get(e.fechamento_id), tipo: "Entrada", desc: { dinheiro: "Dinheiro", debito: "Cartão débito", credito: "Cartão crédito", cartao: "Cartão (não separado)", pix: "Pix" }[e.tipo as string], cat: "", origem: e.tipo === "dinheiro" ? "Caixa físico" : "Conta bancária", valor: toC(e.valor) })));
        if (f.categoria) rows = rows.filter((r) => r.catId === f.categoria);
        rows.sort((a, b) => (a.iso < b.iso ? -1 : 1));
        out = { cols: [{ k: "data", l: "Data" }, { k: "tipo", l: "Tipo" }, { k: "desc", l: "Descrição" }, { k: "cat", l: "Categoria" }, { k: "origem", l: "Origem" }, { k: "valor", l: "Valor", money: true }],
          rows: rows.map((r) => ({ ...r, data: dataBR(r.iso) })) };
      }
      const total: any = { [out.cols[0].k]: "TOTAL" };
      out.cols.filter((c) => c.money).forEach((c) => (total[c.k] = out.rows.reduce((s, r) => s + (r[c.k] || 0), 0)));
      setRes({ ...out, total });
    } catch (e) { erro(e); } finally { setLoad(false); }
  }

  const nomeEmp = empresas.find((e) => e.id === f.empresa); const titulo = `${TIPOS[f.tipo]} — ${nomeEmp?.nome_fantasia || nomeEmp?.razao_social || ""} — ${dataBR(f.ini)} a ${dataBR(f.fim)}`;
  function excel() {
    if (!res) return;
    exportarExcel(TIPOS[f.tipo].replace(/\s/g, "_"), [...res.rows, res.total].map((r) => Object.fromEntries(res.cols.map((c) => [c.l, c.money ? (r[c.k] ?? 0) / 100 : r[c.k]]))), TIPOS[f.tipo]);
  }
  const usaCat = ["despesas", "historico", "pagas", "pendentes"].includes(f.tipo), usaFunc = ["funcionarios", "despesas", "historico"].includes(f.tipo);

  return <div className="space-y-6">
    <h1 className="text-2xl font-bold no-print">Relatórios</h1>
    <Card className="no-print"><div className="grid md:grid-cols-4 gap-3">
      <Select label="Relatório" value={f.tipo} onChange={(e: any) => { setF({ ...f, tipo: e.target.value }); setRes(null); }}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      <Select label="Empresa" value={f.empresa} onChange={(e: any) => setF({ ...f, empresa: e.target.value, categoria: "", funcionario: "" })}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nome_fantasia || e.razao_social}</option>)}</Select>
      <Input label="De" type="date" value={f.ini} onChange={(e: any) => setF({ ...f, ini: e.target.value })} />
      <Input label="Até" type="date" value={f.fim} onChange={(e: any) => setF({ ...f, fim: e.target.value })} />
      {usaCat && <Select label="Categoria" value={f.categoria} onChange={(e: any) => setF({ ...f, categoria: e.target.value })}><option value="">Todas</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select>}
      {usaFunc && <Select label="Funcionário" value={f.funcionario} onChange={(e: any) => setF({ ...f, funcionario: e.target.value })}><option value="">Todos</option>{funcs.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select>}
    </div>
      <div className="flex flex-wrap gap-2 mt-3 items-center"><span className="text-xs text-slate-500">Atalhos:</span>
        <Btn v="ghost" onClick={() => atalhoMes(h.getFullYear(), h.getMonth() + 1)}>Este mês</Btn>
        <Btn v="ghost" onClick={() => { const d = new Date(h.getFullYear(), h.getMonth() - 1, 1); atalhoMes(d.getFullYear(), d.getMonth() + 1); }}>Mês anterior</Btn>
        <Btn v="ghost" onClick={() => atalhoAno(h.getFullYear())}>Este ano</Btn><Btn v="ghost" onClick={() => atalhoAno(h.getFullYear() - 1)}>Ano anterior</Btn>
        <div className="flex-1" /><Btn onClick={gerar} disabled={load}>{load ? "Gerando…" : "Gerar relatório"}</Btn>
        {res && <><Btn v="outline" onClick={excel}>Exportar Excel</Btn><Btn v="outline" onClick={() => window.print()}>Exportar PDF</Btn></>}</div></Card>

    {res && <Card title={titulo}><div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr>{res.cols.map((c) => <Th key={c.k} r={c.money}>{c.l}</Th>)}</tr></thead>
      <tbody>{res.rows.map((r, i) => <tr key={i}>{res.cols.map((c) => <Td key={c.k} r={c.money} className={c.money && r[c.k] < 0 ? "text-red-600" : ""}>{c.money ? brl(r[c.k] ?? 0) : r[c.k]}</Td>)}</tr>)}
        {!res.rows.length && <tr><Td className="text-slate-400">Sem dados no período.</Td></tr>}</tbody>
      <tfoot><tr className="font-bold bg-slate-50">{res.cols.map((c) => <Td key={c.k} r={c.money}>{c.money ? brl(res.total[c.k]) : res.total[c.k] ?? ""}</Td>)}</tr></tfoot>
    </table></div><p className="text-xs text-slate-400 mt-2 print:hidden">Para salvar em PDF, escolha “Salvar como PDF” na janela de impressão.</p></Card>}
  </div>;
}
