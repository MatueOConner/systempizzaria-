"use client";
import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { q } from "@/lib/data";
import { sum, toC } from "@/lib/calc";
import { brl, dataBR, hojeISO, FORMAS, ORIGENS, MESES } from "@/lib/format";
import { Btn, Card, Input, Kpi, Modal, Money, Select, Th, Td, erro } from "@/components/ui";

const vazio = { nome: "", categoria_id: "", descricao: "", valor: "", vencimento: hojeISO(), forma_pagamento: "Pix", origem: "banco", status: "pendente", data_pagamento: "" };

export default function Contas() {
  const { empresa } = useEmpresa();
  const h = new Date();
  const [fil, setFil] = useState({ ano: h.getFullYear(), mes: h.getMonth() + 1 as number | 0, categoria: "", status: "" });
  const [lista, setLista] = useState<any[]>([]); const [cats, setCats] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [pagar, setPagar] = useState<any>(null);
  const [vinculos, setVinculos] = useState<Set<string>>(new Set());
  const hoje = hojeISO();

  const carregar = useCallback(async () => {
    const s = db();
    const ini = fil.mes ? `${fil.ano}-${String(fil.mes).padStart(2, "0")}-01` : `${fil.ano}-01-01`;
    const fim = fil.mes ? `${fil.ano}-${String(fil.mes).padStart(2, "0")}-${new Date(fil.ano, fil.mes, 0).getDate()}` : `${fil.ano}-12-31`;
    // contas que vencem no período OU que foram pagas no período
    const base = () => { let x = s.from("contas_pagar").select("*").eq("empresa_id", empresa!.id);
      if (fil.categoria) x = x.eq("categoria_id", fil.categoria);
      if (fil.status === "pago" || fil.status === "pendente") x = x.eq("status", fil.status);
      return x; };
    const [porVenc, porPag] = await Promise.all([q<any[]>(base().gte("vencimento", ini).lte("vencimento", fim)), q<any[]>(base().gte("data_pagamento", ini).lte("data_pagamento", fim))]);
    let l = [...new Map([...porVenc, ...porPag].map((c) => [c.id, c])).values()].sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
    if (fil.status === "vencida") l = l.filter((c) => c.status === "pendente" && c.vencimento < hoje);
    setLista(l);
    const ids = l.map((c) => c.id);
    const v = ids.length ? await q<any[]>(s.from("saidas").select("conta_pagar_id").eq("empresa_id", empresa!.id).in("conta_pagar_id", ids)) : [];
    setVinculos(new Set(v.map((x) => x.conta_pagar_id)));
  }, [empresa, fil, hoje]);
  useEffect(() => { carregar().catch(erro); }, [carregar]);
  useEffect(() => { db().from("categorias").select("*").eq("empresa_id", empresa!.id).eq("tipo", "conta").order("nome").then(({ data }) => setCats(data ?? [])); }, [empresa]);

  const pagas = lista.filter((c) => c.status === "pago");
  const pend = lista.filter((c) => c.status === "pendente");
  const venc = pend.filter((c) => c.vencimento < hoje);
  const prox = pend.filter((c) => c.vencimento >= hoje).slice(0, 5);
  const nomeCat = (id: string) => cats.find((c) => c.id === id)?.nome ?? "";

  async function salvar(e: any) {
    e.preventDefault();
    if (!form.valor || !form.nome) return alert("Informe nome e valor.");
    try {
      const s = db();
      // Verificação de duplicidade com saídas diárias de mesmo valor na data
      const dataRef = form.status === "pago" ? (form.data_pagamento || hoje) : form.vencimento;
      const fs = await q<any[]>(s.from("fechamentos_diarios").select("id").eq("empresa_id", empresa!.id).eq("data", dataRef));
      if (fs.length) {
        const dup = await q<any[]>(s.from("saidas").select("descricao,conta_pagar_id").eq("empresa_id", empresa!.id).eq("fechamento_id", fs[0].id).eq("valor", form.valor));
        const outros = dup.filter((d) => d.conta_pagar_id !== form.id);
        if (outros.length && !confirm(`Atenção: já existe saída diária de ${dataBR(dataRef)} com o mesmo valor (${outros.map((d) => d.descricao).join(", ")}). Isso pode ser a mesma despesa e seria descontada duas vezes. Salvar mesmo assim?`)) return;
      }
      const dados = { nome: form.nome, categoria_id: form.categoria_id || null, descricao: form.descricao || null, valor: form.valor,
        vencimento: form.vencimento, forma_pagamento: form.forma_pagamento, origem: form.origem };
      if (form.id) {
        const { error } = await s.from("contas_pagar").update(dados).eq("id", form.id).eq("empresa_id", empresa!.id); if (error) throw error;
        // mantém a saída vinculada coerente
        if (vinculos.has(form.id)) await s.rpc("marcar_conta_paga", { p_conta: form.id, p_data: form.data_pagamento || hoje, p_lancar_saida: true });
      } else {
        const { data, error } = await s.from("contas_pagar").insert({ ...dados, empresa_id: empresa!.id }).select("id").single(); if (error) throw error;
        if (form.status === "pago") {
          const d = form.data_pagamento || hoje;
          if (form.origem === "caixa") { setForm(null); setPagar({ ...dados, id: data.id, data: d }); return; }
          const r = await s.rpc("marcar_conta_paga", { p_conta: data.id, p_data: d, p_lancar_saida: false }); if (r.error) throw r.error;
        }
      }
      setForm(null); carregar();
    } catch (e) { erro(e); }
  }

  async function confirmarPagamento(lancarSaida: boolean) {
    const { error } = await db().rpc("marcar_conta_paga", { p_conta: pagar.id, p_data: pagar.data, p_lancar_saida: lancarSaida });
    if (error) erro(error); setPagar(null); carregar();
  }
  async function iniciarPagamento(c: any) {
    const p = { ...c, data: hoje };
    if (c.origem === "caixa") setPagar(p); // pergunta a cada vez se vai também para as saídas do dia
    else { const { error } = await db().rpc("marcar_conta_paga", { p_conta: c.id, p_data: hoje, p_lancar_saida: false }); if (error) erro(error); carregar(); }
  }
  async function desmarcar(c: any) {
    if (!confirm(`Voltar "${c.nome}" para pendente?${vinculos.has(c.id) ? " A saída lançada no fechamento do dia também será removida." : ""}`)) return;
    const { error } = await db().rpc("desmarcar_conta_paga", { p_conta: c.id }); if (error) erro(error); carregar();
  }
  async function excluir(c: any) {
    if (!confirm(`Excluir a conta "${c.nome}"?`)) return;
    const { error } = await db().from("contas_pagar").delete().eq("id", c.id).eq("empresa_id", empresa!.id); if (error) erro(error); carregar();
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-end gap-3"><h1 className="text-2xl font-bold">Contas a pagar</h1><Btn onClick={() => setForm({ ...vazio })}>+ Nova conta</Btn></div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Kpi label="Contas pagas" value={sum(pagas, (c) => c.valor)} tone="green" />
      <Kpi label="Contas pendentes" value={sum(pend, (c) => c.valor)} tone="amber" />
      <Kpi label="Contas vencidas" value={sum(venc, (c) => c.valor)} tone="red" sub={`${venc.length} conta(s)`} />
      <div className="bg-white rounded-xl border p-4 shadow-sm"><div className="text-xs uppercase text-slate-500 mb-1">Próximos vencimentos</div>
        {prox.map((c) => <div key={c.id} className="flex justify-between text-sm"><span className="truncate">{dataBR(c.vencimento).slice(0, 5)} {c.nome}</span><span className="tabular-nums">{brl(toC(c.valor))}</span></div>)}
        {!prox.length && <div className="text-sm text-slate-400">Nenhum</div>}</div>
    </div>
    <Card>
      <div className="flex flex-wrap gap-2 mb-4">
        <Select value={fil.mes} onChange={(e: any) => setFil({ ...fil, mes: +e.target.value })} className="w-36"><option value={0}>Ano inteiro</option>{MESES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}</Select>
        <Input type="number" value={fil.ano} onChange={(e: any) => setFil({ ...fil, ano: +e.target.value })} className="w-24" />
        <Select value={fil.categoria} onChange={(e: any) => setFil({ ...fil, categoria: e.target.value })} className="w-44"><option value="">Todas categorias</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select>
        <Select value={fil.status} onChange={(e: any) => setFil({ ...fil, status: e.target.value })} className="w-36"><option value="">Todas</option><option value="pendente">Pendentes</option><option value="pago">Pagas</option><option value="vencida">Vencidas</option></Select>
      </div>
      <div className="overflow-auto"><table className="w-full text-sm"><thead><tr><Th>Conta</Th><Th>Categoria</Th><Th>Vencimento</Th><Th>Pagamento</Th><Th>Origem</Th><Th>Situação</Th><Th r>Valor</Th><Th /></tr></thead>
        <tbody>{lista.map((c) => { const v = c.status === "pendente" && c.vencimento < hoje; return <tr key={c.id}>
          <Td><div className="font-medium">{c.nome}</div><div className="text-xs text-slate-400">{c.descricao}</div></Td><Td>{nomeCat(c.categoria_id)}</Td>
          <Td>{dataBR(c.vencimento)}</Td><Td>{dataBR(c.data_pagamento)}</Td><Td>{ORIGENS[c.origem] ?? ""}{vinculos.has(c.id) && <div className="text-[10px] text-amber-700">nas saídas do dia</div>}</Td>
          <Td><span className={`text-xs px-2 py-0.5 rounded-full ${c.status === "pago" ? "bg-emerald-100 text-emerald-700" : v ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>{c.status === "pago" ? "Pago" : v ? "Vencida" : "Pendente"}</span></Td>
          <Td r>{brl(toC(c.valor))}</Td>
          <Td r><div className="flex gap-1 justify-end whitespace-nowrap">
            {c.status === "pendente" ? <Btn v="outline" onClick={() => iniciarPagamento(c)}>✓ Pagar</Btn> : <Btn v="ghost" onClick={() => desmarcar(c)}>Desfazer</Btn>}
            <Btn v="ghost" onClick={() => setForm({ ...vazio, ...c, categoria_id: c.categoria_id ?? "", descricao: c.descricao ?? "", data_pagamento: c.data_pagamento ?? "" })}>✎</Btn>
            <Btn v="danger" onClick={() => excluir(c)}>✕</Btn></div></Td></tr>; })}
          {!lista.length && <tr><Td className="text-slate-400">Nenhuma conta no filtro.</Td></tr>}</tbody></table></div>
    </Card>

    <Modal open={!!form} title={form?.id ? "Editar conta" : "Nova conta"} onClose={() => setForm(null)}>
      {form && <form onSubmit={salvar} className="space-y-3">
        <Input label="Nome *" value={form.nome} onChange={(e: any) => setForm({ ...form, nome: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Categoria" value={form.categoria_id} onChange={(e: any) => setForm({ ...form, categoria_id: e.target.value })}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select>
          <Money label="Valor *" value={form.valor} onChange={(v) => setForm({ ...form, valor: v })} /></div>
        <Input label="Descrição" value={form.descricao} onChange={(e: any) => setForm({ ...form, descricao: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Vencimento" type="date" value={form.vencimento} onChange={(e: any) => setForm({ ...form, vencimento: e.target.value })} />
          <Select label="Forma de pagamento" value={form.forma_pagamento ?? ""} onChange={(e: any) => setForm({ ...form, forma_pagamento: e.target.value })}>{FORMAS.map((f) => <option key={f}>{f}</option>)}</Select></div>
        <Select label="Origem do pagamento" value={form.origem ?? "banco"} onChange={(e: any) => setForm({ ...form, origem: e.target.value })}><option value="banco">Conta bancária</option><option value="caixa">Caixa físico</option></Select>
        {!form.id && <div className="grid grid-cols-2 gap-3">
          <Select label="Situação" value={form.status} onChange={(e: any) => setForm({ ...form, status: e.target.value })}><option value="pendente">Pendente</option><option value="pago">Já paga</option></Select>
          {form.status === "pago" && <Input label="Data do pagamento" type="date" value={form.data_pagamento || hoje} onChange={(e: any) => setForm({ ...form, data_pagamento: e.target.value })} />}</div>}
        <Btn className="w-full">Salvar</Btn></form>}
    </Modal>

    <Modal open={!!pagar} title="Pagamento pelo caixa físico" onClose={() => setPagar(null)}>
      {pagar && <div className="space-y-4 text-sm">
        <p><b>{pagar.nome}</b> — {brl(toC(pagar.valor))}</p>
        <Input label="Data do pagamento" type="date" value={pagar.data} onChange={(e: any) => setPagar({ ...pagar, data: e.target.value })} />
        <p>Esta conta também deve aparecer nas <b>SAÍDAS</b> do fechamento diário de {dataBR(pagar.data)}?</p>
        <p className="text-xs text-slate-500">De qualquer forma ela é descontada só uma vez no resultado mensal.</p>
        <div className="flex gap-2"><Btn className="flex-1" onClick={() => confirmarPagamento(true)}>Sim, lançar nas saídas do dia</Btn>
          <Btn v="outline" className="flex-1" onClick={() => confirmarPagamento(false)}>Não, só em Contas a Pagar</Btn></div></div>}
    </Modal>
  </div>;
}
