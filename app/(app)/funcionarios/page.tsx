"use client";
import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { q } from "@/lib/data";
import { sum, toC } from "@/lib/calc";
import { brl, dataBR, hojeISO, FORMAS, ORIGENS, MESES } from "@/lib/format";
import { Btn, Card, Input, Modal, Money, Select, Th, Td, erro } from "@/components/ui";

export default function Funcionarios() {
  const { empresa } = useEmpresa();
  const [funcs, setFuncs] = useState<any[]>([]); const [pags, setPags] = useState<any[]>([]);
  const [ano, setAno] = useState(new Date().getFullYear()); const [filFunc, setFilFunc] = useState("");
  const [fForm, setFForm] = useState<any>(null); const [pForm, setPForm] = useState<any>(null);

  const carregar = useCallback(async () => {
    const s = db();
    setFuncs(await q<any[]>(s.from("funcionarios").select("*").eq("empresa_id", empresa!.id).order("nome")));
    let qq = s.from("pagamentos_funcionarios").select("*").eq("empresa_id", empresa!.id).gte("data", `${ano}-01-01`).lte("data", `${ano}-12-31`).order("data", { ascending: false });
    if (filFunc) qq = qq.eq("funcionario_id", filFunc);
    setPags(await q<any[]>(qq));
  }, [empresa, ano, filFunc]);
  useEffect(() => { carregar().catch(erro); }, [carregar]);
  const nome = (id: string) => funcs.find((f) => f.id === id)?.nome ?? "";

  async function salvarFunc(e: any) {
    e.preventDefault(); const s = db();
    const d = { nome: fForm.nome, cargo: fForm.cargo || null, ativo: fForm.ativo };
    const r = fForm.id ? await s.from("funcionarios").update(d).eq("id", fForm.id).eq("empresa_id", empresa!.id) : await s.from("funcionarios").insert({ ...d, empresa_id: empresa!.id });
    if (r.error) return erro(r.error); setFForm(null); carregar();
  }
  async function salvarPag(e: any) {
    e.preventDefault(); if (!pForm.valor || !pForm.funcionario_id) return alert("Informe funcionário e valor.");
    const s = db();
    const d = { funcionario_id: pForm.funcionario_id, data: pForm.data, valor: pForm.valor, descricao: pForm.descricao || null, forma_pagamento: pForm.forma_pagamento, origem: pForm.origem };
    const r = pForm.id ? await s.from("pagamentos_funcionarios").update(d).eq("id", pForm.id).eq("empresa_id", empresa!.id) : await s.from("pagamentos_funcionarios").insert({ ...d, empresa_id: empresa!.id });
    if (r.error) return erro(r.error); setPForm(null); carregar();
  }
  async function excluirPag(p: any) {
    if (!confirm("Excluir este pagamento?")) return;
    const { error } = await db().from("pagamentos_funcionarios").delete().eq("id", p.id).eq("empresa_id", empresa!.id); if (error) erro(error); carregar();
  }

  // histórico por funcionário × mês
  const visiveis = funcs.filter((f) => !filFunc || f.id === filFunc);
  const porMes = (fid: string, m: number) => sum(pags.filter((p) => p.funcionario_id === fid && +p.data.slice(5, 7) === m), (p) => p.valor);

  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-end gap-3"><h1 className="text-2xl font-bold">Funcionários</h1>
      <div className="flex gap-2"><Btn v="outline" onClick={() => setFForm({ nome: "", cargo: "", ativo: true })}>+ Funcionário</Btn>
        <Btn disabled={!funcs.length} onClick={() => setPForm({ funcionario_id: filFunc || funcs.find((f) => f.ativo)?.id || "", data: hojeISO(), valor: "", descricao: "", forma_pagamento: "Pix", origem: "banco" })}>+ Pagamento</Btn></div></div>

    <Card title="Cadastro"><div className="flex flex-wrap gap-2">
      {funcs.map((f) => <button key={f.id} onClick={() => setFForm(f)} className={`px-3 py-2 rounded-lg border text-sm ${f.ativo ? "" : "opacity-50"}`}>{f.nome}{f.cargo && <span className="text-slate-400"> · {f.cargo}</span>}{!f.ativo && " (inativo)"}</button>)}
      {!funcs.length && <p className="text-sm text-slate-500">Cadastre o primeiro funcionário (ex.: João) em “+ Funcionário”.</p>}</div></Card>

    <div className="flex gap-2 items-end"><Input label="Ano" type="number" value={ano} onChange={(e: any) => setAno(+e.target.value)} className="w-24" />
      <Select label="Funcionário" value={filFunc} onChange={(e: any) => setFilFunc(e.target.value)} className="w-52"><option value="">Todos</option>{funcs.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</Select></div>

    <Card title={`Histórico por mês — ${ano}`}><div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr><Th>Funcionário</Th>{MESES.map((m) => <Th key={m} r>{m.slice(0, 3)}</Th>)}<Th r>Total</Th></tr></thead>
      <tbody>{visiveis.map((f) => <tr key={f.id}><Td className="font-medium">{f.nome}</Td>{MESES.map((_, i) => <Td key={i} r>{porMes(f.id, i + 1) ? brl(porMes(f.id, i + 1)) : "–"}</Td>)}
        <Td r className="font-bold">{brl(sum(pags.filter((p) => p.funcionario_id === f.id), (p) => p.valor))}</Td></tr>)}</tbody></table></div></Card>

    <Card title="Pagamentos"><div className="overflow-auto"><table className="w-full text-sm">
      <thead><tr><Th>Data</Th><Th>Funcionário</Th><Th>Descrição</Th><Th>Forma</Th><Th>Origem</Th><Th r>Valor</Th><Th /></tr></thead>
      <tbody>{pags.map((p) => <tr key={p.id}><Td>{dataBR(p.data)}</Td><Td>{nome(p.funcionario_id)}</Td><Td>{p.descricao}</Td><Td>{p.forma_pagamento}</Td><Td>{ORIGENS[p.origem]}</Td><Td r>{brl(toC(p.valor))}</Td>
        <Td r><button className="text-slate-400 mr-2" onClick={() => setPForm({ ...p, descricao: p.descricao ?? "" })}>✎</button><button className="text-red-400" onClick={() => excluirPag(p)}>✕</button></Td></tr>)}
        {!pags.length && <tr><Td className="text-slate-400">Nenhum pagamento no período.</Td></tr>}</tbody></table></div></Card>

    <Modal open={!!fForm} title={fForm?.id ? "Editar funcionário" : "Novo funcionário"} onClose={() => setFForm(null)}>
      {fForm && <form onSubmit={salvarFunc} className="space-y-3">
        <Input label="Nome *" required value={fForm.nome} onChange={(e: any) => setFForm({ ...fForm, nome: e.target.value })} />
        <Input label="Cargo" value={fForm.cargo ?? ""} onChange={(e: any) => setFForm({ ...fForm, cargo: e.target.value })} />
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={fForm.ativo} onChange={(e) => setFForm({ ...fForm, ativo: e.target.checked })} /> Ativo (aparece como coluna no fechamento mensal)</label>
        <Btn className="w-full">Salvar</Btn></form>}</Modal>

    <Modal open={!!pForm} title={pForm?.id ? "Editar pagamento" : "Novo pagamento"} onClose={() => setPForm(null)}>
      {pForm && <form onSubmit={salvarPag} className="space-y-3">
        <Select label="Funcionário *" value={pForm.funcionario_id} onChange={(e: any) => setPForm({ ...pForm, funcionario_id: e.target.value })}><option value="">—</option>{funcs.filter((f) => f.ativo || f.id === pForm.funcionario_id).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</Select>
        <div className="grid grid-cols-2 gap-3"><Input label="Data" type="date" value={pForm.data} onChange={(e: any) => setPForm({ ...pForm, data: e.target.value })} />
          <Money label="Valor *" value={pForm.valor} onChange={(v) => setPForm({ ...pForm, valor: v })} /></div>
        <Input label="Descrição" value={pForm.descricao} onChange={(e: any) => setPForm({ ...pForm, descricao: e.target.value })} />
        <div className="grid grid-cols-2 gap-3"><Select label="Forma" value={pForm.forma_pagamento ?? ""} onChange={(e: any) => setPForm({ ...pForm, forma_pagamento: e.target.value })}>{FORMAS.map((f) => <option key={f}>{f}</option>)}</Select>
          <Select label="Origem" value={pForm.origem} onChange={(e: any) => setPForm({ ...pForm, origem: e.target.value })}><option value="banco">Conta bancária</option><option value="caixa">Caixa físico</option></Select></div>
        <Btn className="w-full">Salvar</Btn></form>}</Modal>
  </div>;
}
