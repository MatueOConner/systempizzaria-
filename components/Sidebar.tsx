"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useEmpresa, KEY } from "@/lib/empresa";
import ModoEscuro from "./ModoEscuro";
import { auth } from "@/lib/db";

const itens = [
  ["/dashboard", "Dashboard"], ["/fechamento-diario", "Fechamento diário"], ["/fechamento-mensal", "Fechamento mensal"],
  ["/contas", "Contas a pagar"], ["/funcionarios", "Funcionários"], ["/relatorios", "Relatórios"], ["/configuracoes", "Configurações"],
];

export default function Sidebar() {
  const { empresa } = useEmpresa();
  const p = usePathname(); const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const nome = empresa?.nome_fantasia || empresa?.razao_social;
  return <>
    <div className="md:hidden flex items-center justify-between bg-slate-900 text-white px-4 py-3 no-print">
      <span className="font-semibold truncate">{nome}</span><div className="flex items-center gap-1"><ModoEscuro className="hover:bg-slate-800" /><button onClick={() => setAberto(!aberto)} className="px-2">☰</button></div></div>
    <aside className={`${aberto ? "block" : "hidden"} md:block w-full md:w-60 md:min-h-screen bg-slate-900 text-slate-200 no-print md:sticky md:top-0`}>
      <div className="p-4 border-b border-slate-800 hidden md:block">
        {empresa?.logo_url && <img src={empresa.logo_url} alt="" className="h-10 mb-2 rounded bg-white p-1" />}
        <div className="text-[11px] uppercase text-slate-500">Empresa selecionada</div>
        <div className="font-semibold text-white leading-tight">{nome}</div>
      </div>
      <nav className="p-2 space-y-1">
        {itens.map(([h, l]) => <Link key={h} href={h} onClick={() => setAberto(false)}
          className={`block px-3 py-2 rounded-lg text-sm ${p.startsWith(h) ? "bg-slate-700 text-white" : "hover:bg-slate-800"}`}>{l}</Link>)}
        <button onClick={() => { localStorage.removeItem(KEY); router.push("/empresas"); }} className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-slate-800">⇄ Trocar empresa</button>
        <button onClick={async () => { await auth.sair(); localStorage.removeItem(KEY); router.push("/login"); }} className="w-full text-left px-3 py-2 rounded-lg text-sm text-slate-400 hover:bg-slate-800">Sair</button>
        <ModoEscuro className="hidden md:block w-full text-left text-slate-300 hover:bg-slate-800 mt-2 border border-slate-700" />
      </nav>
    </aside></>;
}
