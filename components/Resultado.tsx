"use client";
import { brl } from "@/lib/format";
import { Card } from "./ui";

/** Resumo do resultado financeiro mensal + separação caixa físico x banco */
export default function Resultado({ r }: { r: any }) {
  const L = ({ n, l, v, neg, b }: any) => <div className={`flex justify-between py-2 border-b border-slate-100 ${b ? "font-bold text-base" : ""}`}>
    <span>{n && <span className="text-slate-400 mr-2">{n}.</span>}{l}</span><span className={`tabular-nums ${v < 0 ? "text-red-600" : ""}`}>{neg ? "− " : ""}{brl(v)}</span></div>;
  return <div className="grid lg:grid-cols-2 gap-4">
    <Card title="Resultado financeiro do mês">
      <div className="text-sm">
        <L n={1} l="Faturamento bruto" v={r.faturamentoBruto} />
        <L n={2} l="Total de saídas diárias" v={r.totalSaidas} neg />
        <L n={3} l="Total de pagamentos de funcionários" v={r.totalFuncionarios} neg />
        <L n={4} l="Total de contas pagas" v={r.totalContasPagas} neg />
        {r.contasJaNasSaidas > 0 && <p className="text-xs text-amber-700 py-1">Mais {brl(r.contasJaNasSaidas)} em contas pagas que já estão nas saídas diárias (não descontadas de novo).</p>}
        <L n={6} l="RESULTADO REALIZADO" v={r.realizado} b />
        <L n={5} l="Contas pendentes do mês" v={r.totalContasPendentes} neg />
        <L l="RESULTADO PROJETADO" v={r.projetado} b />
      </div></Card>
    <Card title="Dinheiro × resultado">
      <p className="text-xs text-slate-500 mb-3">Movimento do mês por origem do dinheiro. Isto não é lucro: uma conta paga pelo banco reduz o resultado, mas não tira dinheiro do caixa físico.</p>
      <div className="text-sm">
        <L l="Movimento do caixa físico" v={r.caixaFisico} />
        <p className="text-xs text-slate-400 pb-2">Dinheiro recebido − tudo o que foi pago com origem “caixa físico”</p>
        <L l="Movimento das contas bancárias" v={r.banco} />
        <p className="text-xs text-slate-400 pb-2">Cartão + Pix recebidos − tudo o que foi pago com origem “conta bancária”</p>
      </div></Card>
  </div>;
}
