"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { carregarPeriodo, q } from "@/lib/data";
import { resultadoPeriodo, resumoDiario } from "@/lib/calc";
import { brl, dataBR, limitesMes, MESES } from "@/lib/format";
import { Card, Kpi, PeriodoMes, Th, Td, erro } from "@/components/ui";

export default function Dashboard() {
  const { empresa } = useEmpresa();
  const h = new Date();
  const [ano, setAno] = useState(h.getFullYear()); const [mes, setMes] = useState(h.getMonth() + 1);
  const [r, setR] = useState<any>(null); const [serie, setSerie] = useState<any[]>([]); const [ult, setUlt] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      const { ini, fim } = limitesMes(ano, mes);
      setR(resultadoPeriodo(await carregarPeriodo(empresa!.id, ini, fim)));
      // gráfico: últimos 6 meses
      const meses = Array.from({ length: 6 }, (_, i) => { const d = new Date(ano, mes - 6 + i, 1); return [d.getFullYear(), d.getMonth() + 1]; });
      const s = await Promise.all(meses.map(async ([a, m]) => {
        const l = limitesMes(a, m); const x = resultadoPeriodo(await carregarPeriodo(empresa!.id, l.ini, l.fim));
        return { mes: `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}`, Faturamento: x.faturamentoBruto / 100,
          Despesas: (x.totalSaidas + x.totalFuncionarios + x.totalContasPagas) / 100 };
      }));
      setSerie(s);
      // últimos fechamentos
      const fs = await q<any[]>(db().from("fechamentos_diarios").select("id,data").eq("empresa_id", empresa!.id).order("data", { ascending: false }).limit(7));
      const ids = fs.map((f) => f.id);
      const [en, sa] = ids.length ? await Promise.all([
        q<any[]>(db().from("entradas").select("fechamento_id,tipo,valor").eq("empresa_id", empresa!.id).in("fechamento_id", ids)),
        q<any[]>(db().from("saidas").select("fechamento_id,valor").eq("empresa_id", empresa!.id).in("fechamento_id", ids))]) : [[], []];
      setUlt(fs.map((f) => ({ data: f.data, ...resumoDiario(en.filter((e) => e.fechamento_id === f.id), sa.filter((s) => s.fechamento_id === f.id)) })));
    })().catch(erro);
  }, [empresa, ano, mes]);

  if (!r) return <p>Carregando…</p>;
  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-end gap-3"><div><h1 className="text-2xl font-bold">Dashboard</h1><p className="text-slate-500 text-sm">{MESES[mes - 1]} de {ano}</p></div>
      <PeriodoMes ano={ano} mes={mes} onChange={(a, m) => { setAno(a); setMes(m); }} /></div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Kpi label="Faturamento bruto do mês" value={r.faturamentoBruto} tone="red" />
      <Kpi label="Saídas diárias" value={r.totalSaidas} />
      <Kpi label="Pagamentos de funcionários" value={r.totalFuncionarios} />
      <Kpi label="Contas pagas" value={r.totalContasPagas + r.contasJaNasSaidas} />
      <Kpi label="Contas pendentes" value={r.totalContasPendentes} tone="amber" />
      <Kpi label="Total de despesas" value={r.totalSaidas + r.totalFuncionarios + r.totalContasPagas} />
      <Kpi label="Resultado realizado" value={r.realizado} tone="green" />
      <Kpi label="Resultado projetado" value={r.projetado} tone="green" sub="considerando contas pendentes" />
    </div>
    <div className="grid lg:grid-cols-3 gap-4">
      <Card title="Faturamento × despesas (6 meses)" className="lg:col-span-2"><div className="h-72">
        <ResponsiveContainer><BarChart data={serie}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" />
          <YAxis tickFormatter={(v) => `R$ ${(v / 1000).toFixed(0)}k`} width={70} /><Tooltip formatter={(v: any) => brl(Math.round(v * 100))} /><Legend />
          <Bar dataKey="Faturamento" fill="#dc2626" radius={[4, 4, 0, 0]} /><Bar dataKey="Despesas" fill="#64748b" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card title="Últimos fechamentos" right={<Link href="/fechamento-diario" className="text-sm text-slate-500 underline">abrir</Link>}>
        <table className="w-full text-sm"><thead><tr><Th>Data</Th><Th r>Entradas</Th><Th r>Resultado</Th></tr></thead><tbody>
          {ult.map((u) => <tr key={u.data}><Td>{dataBR(u.data)}</Td><Td r>{brl(u.totalEntradas)}</Td><Td r className={u.resultado < 0 ? "text-red-600" : ""}>{brl(u.resultado)}</Td></tr>)}
          {!ult.length && <tr><Td className="text-slate-400">Nenhum fechamento ainda.</Td></tr>}</tbody></table></Card>
    </div>
  </div>;
}
