"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { db, auth } from "@/lib/db";
import { KEY, type Empresa } from "@/lib/empresa";
import { Btn, Modal } from "@/components/ui";
import FormEmpresa from "@/components/FormEmpresa";
import ModoEscuro from "@/components/ModoEscuro";

export default function Empresas() {
  const [lista, setLista] = useState<Empresa[] | null>(null);
  const [modal, setModal] = useState<Partial<Empresa> | null>(null);
  const router = useRouter();
  const carregar = () => db().from("empresas").select("*").order("razao_social").then(({ data }) => setLista(data ?? []));
  useEffect(() => { carregar(); }, []);
  const abrir = (id: string) => { localStorage.setItem(KEY, id); router.push("/dashboard"); };
  return <div className="min-h-screen p-6 md:p-12 max-w-4xl mx-auto">
    <div className="flex justify-between items-center mb-6"><h1 className="text-2xl font-bold">Suas empresas</h1>
      <div className="flex gap-2"><ModoEscuro className="border border-slate-300 hover:bg-slate-100" /><Btn onClick={() => setModal({})}>+ Nova empresa</Btn>
        <Btn v="ghost" onClick={async () => { await auth.sair(); router.push("/login"); }}>Sair</Btn></div></div>
    {lista === null ? <p>Carregando…</p> : lista.length === 0 ? <p className="text-slate-500">Nenhuma empresa cadastrada. Clique em “Nova empresa”.</p> :
      <div className="grid md:grid-cols-2 gap-4">{lista.map((e) =>
        <div key={e.id} className="bg-white rounded-xl border p-5 shadow-sm flex gap-4 items-start">
          {e.logo_url ? <img src={e.logo_url} className="w-14 h-14 object-contain rounded" alt="" /> : <div className="w-14 h-14 rounded bg-slate-200 flex items-center justify-center font-bold text-slate-500">{(e.nome_fantasia || e.razao_social)[0]}</div>}
          <div className="flex-1 min-w-0"><div className="font-semibold">{e.nome_fantasia || e.razao_social}</div>
            <div className="text-sm text-slate-500 truncate">{e.razao_social}</div><div className="text-xs text-slate-400">{e.cnpj}</div>
            <div className="flex gap-2 mt-3"><Btn onClick={() => abrir(e.id)}>Acessar</Btn><Btn v="outline" onClick={() => setModal(e)}>Editar</Btn></div></div>
        </div>)}</div>}
    <Modal open={!!modal} title={modal?.id ? "Editar empresa" : "Nova empresa"} onClose={() => setModal(null)}>
      {modal && <FormEmpresa inicial={modal} onSalvo={() => { setModal(null); carregar(); }} />}</Modal>
  </div>;
}
