"use client";
import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { q } from "@/lib/data";
import { sum, toC } from "@/lib/calc";
import { brl, dataBR, hojeISO, FORMAS, ORIGENS, MESES, limitesMes } from "@/lib/format";
import { Btn, Card, Input, Kpi, Modal, Money, PeriodoMes, Select, Th, Td, erro } from "@/components/ui";

const vazio = { nome: "", categoria_id: "", descricao: "", valor: "", vencimento: hojeISO(), forma_pagamento: "Pix", origem: "banco", status: "pendente", data_pagamento: "" };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function Contas() {
  const { empresa } = useEmpresa();
  const E = empresa!.id;
  const h = new Date();
  const [ano, setAno] = useState(h.getFullYear()); const [mes, setMes] = useState(h.getMonth() + 1);
  const { ini, fim } = limitesMes(ano, mes);
  const hoje = hojeISO();
  const dataPadrao = hoje >= ini && hoje <= fim ? hoje : fim;   // data sugerida para o pagamento

  const [fixas, setFixas] = useState<any[]>([]);
  const [contas, setContas] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [vinculos, setVinculos] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<any>(null);         // conta avulsa (nova/editar)
  const [pagar, setPagar] = useState<any>(null);       // avulsa paga pelo caixa: pergunta das saídas
  const [editFixa, setEditFixa] = useState<any>(null); // editar valor/data de uma conta fixa paga
  const [gerir, setGerir] = useState(false);
  const [carregado, setCarregado] = useState(false);

  const carregar = useCallback(async () => {
    const s = db();
    const base = () => s.from("contas_pagar").select("*").eq("empresa_id", E);
    const [fx, a, b, c] = await Promise.all([
      q<any[]>(s.from("contas_fixas").select("*").eq("empresa_id", E).order("ordem").order("created_at")),
      q<any[]>(base().gte("vencimento", ini).lte("vencimento", fim)),
      q<any[]>(base().gte("data_pagamento", ini).lte("data_pagamento", fim)),
      q<any[]>(base().eq("competencia", ini)),
    ]);
    const l = [...new Map([...a, ...b, ...c].map((x) => [x.id, x])).values()].sort((x, y) => (x.vencimento < y.vencimento ? -1 : x.vencimento > y.vencimento ? 1 : 0));
    setFixas(fx); setContas(l);
    const ids = l.map((x) => x.id);
    const v = ids.length ? await q<any[]>(s.from("saidas").select("conta_pagar_id").eq("empresa_id", E).in("conta_pagar_id", ids)) : [];
    setVinculos(new Set(v.map((x) => x.conta_pagar_id)));
    setCarregado(true);
  }, [E, ini, fim]);
  useEffect(() => { carregar().catch(erro); }, [carregar]);
  useEffect(() => { db().from("categorias").select("*").eq("empresa_id", E).eq("tipo", "conta").order("nome").then(({ data }) => setCats(data ?? [])); }, [E]);
  const nomeCat = (id: string) => cats.find((c) => c.id === id)?.nome ?? "";

  // ---- monta as linhas das contas fixas do mês ----
  const usadas = new Set<string>();
  const linhasFixas = fixas.map((f) => {
    const reg = contas.find((c) => c.conta_fixa_id === f.id && c.competencia === ini);
    if (reg) usadas.add(reg.id);
    // contas lançadas antes desta lista (ex.: importadas da planilha), pagas no mês, contam como esta conta fixa:
    // mesmo nome, ou — se vieram da importação — mesma categoria (ex.: "Unifique" → Internet, "Marketing 1" → Marketing)
    const legado = reg ? [] : contas.filter((c) => !c.conta_fixa_id && c.status === "pago" && !usadas.has(c.id) &&
      (norm(c.nome) === norm(f.nome) || (!!c.importacao_id && !!f.categoria_id && c.categoria_id === f.categoria_id)));
    legado.forEach((c) => usadas.add(c.id));
    return { fixa: f, reg, legado };
  }).filter((x) => x.fixa.ativo || x.reg || x.legado.length);
  const outras = contas.filter((c) => !usadas.has(c.id));
  const pagosNoMes = contas.filter((c) => c.status === "pago" && c.data_pagamento >= ini && c.data_pagamento <= fim);
  const emAberto = linhasFixas.filter((x) => x.fixa.ativo && !x.reg && !x.legado.length);
  const pend = outras.filter((c) => c.status === "pendente");
  const venc = pend.filter((c) => c.vencimento < hoje);

  // ---- conta fixa: pagar / editar / desfazer ----
  async function avisoDuplicidade(valor: string, data: string, ignorar?: string) {
    const fs = await q<any[]>(db().from("fechamentos_diarios").select("id").eq("empresa_id", E).eq("data", data));
    if (!fs.length) return true;
    const dup = (await q<any[]>(db().from("saidas").select("descricao,conta_pagar_id").eq("empresa_id", E).eq("fechamento_id", fs[0].id).eq("valor", valor))).filter((d) => d.conta_pagar_id !== ignorar);
    return !dup.length || confirm(`Atenção: já existe saída diária de ${dataBR(data)} com o mesmo valor (${dup.map((d) => d.descricao).join(", ")}). Pode ser a mesma despesa e seria descontada duas vezes. Continuar?`);
  }
  async function pagarFixa(f: any, valor: string, data: string) {
    if (!valor) { alert(`Digite o valor de ${f.nome}.`); return false; }
    if (!data) { alert("Informe a data do pagamento."); return false; }
    if ((data < ini || data > fim) && !confirm(`A data ${dataBR(data)} não é de ${MESES[mes - 1]}. Esta conta vai contar no resultado do mês da data (${MESES[+data.slice(5, 7) - 1]}). Continuar?`)) return false;
    if (!(await avisoDuplicidade(valor, data))) return false;
    const { error } = await db().from("contas_pagar").insert({ empresa_id: E, nome: f.nome, categoria_id: f.categoria_id, valor, vencimento: data, data_pagamento: data,
      status: "pago", conta_fixa_id: f.id, competencia: ini, origem: null, forma_pagamento: null });
    if (error) { erro(error); return false; }
    carregar(); return true;
  }
  async function salvarEdicaoFixa(e: any) {
    e.preventDefault();
    if (!editFixa.valor || !editFixa.data_pagamento) return alert("Informe valor e data.");
    const { error } = await db().from("contas_pagar").update({ valor: editFixa.valor, data_pagamento: editFixa.data_pagamento, vencimento: editFixa.data_pagamento })
      .eq("id", editFixa.id).eq("empresa_id", E);
    if (error) return erro(error);
    setEditFixa(null); carregar();
  }
  async function desfazerFixa(reg: any) {
    if (!confirm(`Desfazer o pagamento de "${reg.nome}" (${brl(toC(reg.valor))})? A conta volta a ficar em aberto neste mês.${vinculos.has(reg.id) ? " A saída lançada no fechamento do dia também será removida." : ""}`)) return;
    const { error } = await db().from("contas_pagar").delete().eq("id", reg.id).eq("empresa_id", E);
    if (error) erro(error); else carregar();
  }

  // ---- contas avulsas (mesmo funcionamento de antes) ----
  async function salvar(e: any) {
    e.preventDefault();
    if (!form.valor || !form.nome) return alert("Informe nome e valor.");
    try {
      const s = db();
      const dataRef = form.status === "pago" ? (form.data_pagamento || hoje) : form.vencimento;
      if (!(await avisoDuplicidade(form.valor, dataRef, form.id))) return;
      const dados = { nome: form.nome, categoria_id: form.categoria_id || null, descricao: form.descricao || null, valor: form.valor,
        vencimento: form.vencimento, forma_pagamento: form.forma_pagamento, origem: form.origem };
      if (form.id) {
        const { error } = await s.from("contas_pagar").update(dados).eq("id", form.id).eq("empresa_id", E); if (error) throw error;
        if (vinculos.has(form.id)) await s.rpc("marcar_conta_paga", { p_conta: form.id, p_data: form.data_pagamento || hoje, p_lancar_saida: true });
      } else {
        const { data, error } = await s.from("contas_pagar").insert({ ...dados, empresa_id: E }).select("id").single(); if (error) throw error;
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
    if (c.origem === "caixa") setPagar({ ...c, data: hoje });
    else { const { error } = await db().rpc("marcar_conta_paga", { p_conta: c.id, p_data: hoje, p_lancar_saida: false }); if (error) erro(error); carregar(); }
  }
  async function desmarcar(c: any) {
    if (!confirm(`Voltar "${c.nome}" para pendente?${vinculos.has(c.id) ? " A saída lançada no fechamento do dia também será removida." : ""}`)) return;
    const { error } = await db().rpc("desmarcar_conta_paga", { p_conta: c.id }); if (error) erro(error); carregar();
  }
  async function excluir(c: any) {
    if (!confirm(`Excluir a conta "${c.nome}"?`)) return;
    const { error } = await db().from("contas_pagar").delete().eq("id", c.id).eq("empresa_id", E); if (error) erro(error); carregar();
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-end gap-3">
      <div><h1 className="text-2xl font-bold">Contas a pagar</h1><p className="text-slate-500 text-sm">{MESES[mes - 1]} de {ano}</p></div>
      <PeriodoMes ano={ano} mes={mes} onChange={(a, m) => { setAno(a); setMes(m); }} />
    </div>

    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Kpi label="Pago no mês" value={sum(pagosNoMes, (c) => c.valor)} tone="green" sub={`${pagosNoMes.length} conta(s)`} />
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm"><div className="text-xs uppercase tracking-wide text-slate-500">Contas fixas em aberto</div>
        <div className={`text-2xl font-bold mt-1 ${emAberto.length ? "text-amber-600" : "text-emerald-600"}`}>{emAberto.length} de {linhasFixas.filter((x) => x.fixa.ativo).length}</div>
        <div className="text-xs text-slate-400 mt-1 truncate">{emAberto.length ? emAberto.map((x) => x.fixa.nome).join(", ") : "todas pagas"}</div></div>
      <Kpi label="Outras pendentes" value={sum(pend, (c) => c.valor)} tone="amber" sub={`${pend.length} conta(s)`} />
      <Kpi label="Vencidas" value={sum(venc, (c) => c.valor)} tone="red" sub={`${venc.length} conta(s)`} />
    </div>

    {/* ---------- CONTAS FIXAS DO MÊS ---------- */}
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200" style={{ background: "var(--pl-cab)" }}>
        <div><h2 className="font-semibold text-black">CONTAS FIXAS — {MESES[mes - 1].toUpperCase()}</h2>
          <p className="text-xs text-slate-600">Preencha o valor e a data quando pagar</p></div>
        <Btn v="outline" onClick={() => setGerir(true)}>⚙ Gerenciar lista</Btn>
      </header>
      <div className="p-4 overflow-auto">
        {!carregado ? <p className="text-sm text-slate-500">Carregando…</p> : !linhasFixas.length ? <p className="text-sm text-slate-500">Nenhuma conta fixa. Clique em “Gerenciar lista” para adicionar (ex.: Energia, Internet).</p> :
        <table className="planilha w-full text-sm">
          <thead><tr><th className="text-left">CONTA</th><th>VALOR</th><th>DATA DO PAGAMENTO</th><th>SITUAÇÃO</th><th></th></tr></thead>
          <tbody>{linhasFixas.map(({ fixa, reg, legado }) => <LinhaFixa key={fixa.id + ini} fixa={fixa} reg={reg} legado={legado} categoria={nomeCat(fixa.categoria_id)}
            dataPadrao={dataPadrao} onPagar={pagarFixa} onEditar={(r: any) => setEditFixa({ ...r })} onDesfazer={desfazerFixa} noCaixa={reg && vinculos.has(reg.id)} />)}</tbody>
          <tfoot><tr><td>TOTAL PAGO</td><td>{brl(linhasFixas.reduce((s, x) => s + (x.reg?.status === "pago" ? toC(x.reg.valor) : 0) + sum(x.legado, (c) => c.valor), 0))}</td><td></td><td></td><td></td></tr></tfoot>
        </table>}
      </div>
    </section>

    {/* ---------- OUTRAS CONTAS ---------- */}
    <Card title="Outras contas do mês" right={<Btn onClick={() => setForm({ ...vazio, vencimento: dataPadrao })}>+ Conta avulsa</Btn>}>
      <p className="text-xs text-slate-500 mb-3">Contas que não se repetem todo mês (fornecedor, manutenção, dedetização…). Podem ficar pendentes com vencimento.</p>
      <div className="overflow-auto"><table className="w-full text-sm"><thead><tr><Th>Conta</Th><Th>Categoria</Th><Th>Vencimento</Th><Th>Pagamento</Th><Th>Situação</Th><Th r>Valor</Th><Th /></tr></thead>
        <tbody>{outras.map((c) => { const v = c.status === "pendente" && c.vencimento < hoje; return <tr key={c.id}>
          <Td><div className="font-medium">{c.nome}</div><div className="text-xs text-slate-400">{c.descricao}{vinculos.has(c.id) && " · nas saídas do dia"}</div></Td><Td>{nomeCat(c.categoria_id)}</Td>
          <Td>{dataBR(c.vencimento)}</Td><Td>{dataBR(c.data_pagamento)}</Td>
          <Td><span className={`text-xs px-2 py-0.5 rounded-full ${c.status === "pago" ? "bg-emerald-100 text-emerald-700" : v ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>{c.status === "pago" ? "Pago" : v ? "Vencida" : "Pendente"}</span></Td>
          <Td r className="whitespace-nowrap">{brl(toC(c.valor))}</Td>
          <Td r><div className="flex gap-1 justify-end whitespace-nowrap">
            {c.status === "pendente" ? <Btn v="outline" onClick={() => iniciarPagamento(c)}>✓ Pagar</Btn> : <Btn v="ghost" onClick={() => desmarcar(c)}>Desfazer</Btn>}
            <Btn v="ghost" onClick={() => setForm({ ...vazio, ...c, categoria_id: c.categoria_id ?? "", descricao: c.descricao ?? "", data_pagamento: c.data_pagamento ?? "" })}>✎</Btn>
            <Btn v="danger" onClick={() => excluir(c)}>✕</Btn></div></Td></tr>; })}
          {!outras.length && <tr><Td className="text-slate-400">Nenhuma outra conta neste mês.</Td></tr>}</tbody></table></div>
    </Card>

    <Modal open={!!editFixa} title={`Editar pagamento — ${editFixa?.nome ?? ""}`} onClose={() => setEditFixa(null)}>
      {editFixa && <form onSubmit={salvarEdicaoFixa} className="space-y-3">
        <Money label="Valor" value={editFixa.valor} onChange={(v) => setEditFixa({ ...editFixa, valor: v })} autoFocus />
        <Input label="Data do pagamento" type="date" value={editFixa.data_pagamento} onChange={(e: any) => setEditFixa({ ...editFixa, data_pagamento: e.target.value })} />
        <Btn className="w-full">Salvar</Btn></form>}
    </Modal>

    <Modal open={gerir} title="Contas fixas da empresa" onClose={() => { setGerir(false); carregar(); }}>
      <GerenciarFixas empresaId={E} fixas={fixas} cats={cats} onMudou={carregar} />
    </Modal>

    <Modal open={!!form} title={form?.id ? "Editar conta" : "Nova conta avulsa"} onClose={() => setForm(null)}>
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

/** Uma linha da lista de contas fixas: em aberto (campos para pagar) ou paga (valor, data, editar/desfazer). */
function LinhaFixa({ fixa, reg, legado, categoria, dataPadrao, onPagar, onEditar, onDesfazer, noCaixa }: any) {
  const [valor, setValor] = useState(""); const [data, setData] = useState(dataPadrao); const [k, setK] = useState(0);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => setData(dataPadrao), [dataPadrao]);
  const nome = <td><div className="conta-nome">{fixa.nome}</div>{categoria && norm(categoria) !== norm(fixa.nome) && <div className="text-[11px] text-slate-500">{categoria}</div>}</td>;
  if (reg) return <tr>
    {nome}
    <td className="conta-valor">{brl(toC(reg.valor))}</td>
    <td className="text-center">{dataBR(reg.data_pagamento ?? reg.vencimento)}</td>
    <td className="text-center"><span className={`text-xs px-2 py-0.5 rounded-full ${reg.status === "pago" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{reg.status === "pago" ? "✓ Pago" : "Pendente"}</span>
      {noCaixa && <div className="text-[10px] text-amber-700">nas saídas do dia</div>}</td>
    <td className="text-right whitespace-nowrap"><Btn v="ghost" onClick={() => onEditar(reg)}>✎</Btn><Btn v="ghost" onClick={() => onDesfazer(reg)}>Desfazer</Btn></td></tr>;
  if (legado.length) return <tr>
    {nome}
    <td className="conta-valor">{brl(legado.reduce((s: number, c: any) => s + toC(c.valor), 0))}</td>
    <td className="text-center">{[...new Set(legado.map((c: any) => dataBR(c.data_pagamento)))].join(", ")}</td>
    <td className="text-center"><span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">✓ Pago</span>
      <div className="text-[10px] text-slate-500">lançada antes{legado.some((c: any) => norm(c.nome) !== norm(fixa.nome)) ? `: ${legado.map((c: any) => c.nome).join(" + ")}` : " (importada)"}</div></td>
    <td></td></tr>;
  if (!fixa.ativo) return null;
  async function enviar(e?: any) {
    e?.preventDefault(); setEnviando(true);
    const ok = await onPagar(fixa, valor, data); setEnviando(false);
    if (ok) { setValor(""); setK(k + 1); }
  }
  return <tr>
    {nome}
    <td style={{ minWidth: 140 }}><form onSubmit={enviar}><Money key={k} value={valor} onChange={setValor} /></form></td>
    <td className="text-center" style={{ minWidth: 160 }}><input type="date" value={data} onChange={(e) => setData(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white" /></td>
    <td className="text-center"><span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">Em aberto</span></td>
    <td className="text-right"><Btn onClick={() => enviar()} disabled={enviando || !valor}>✓ Pagar</Btn></td></tr>;
}

/** Adicionar, renomear, trocar categoria, reordenar e remover contas fixas. */
function GerenciarFixas({ empresaId, fixas, cats, onMudou }: any) {
  const [novo, setNovo] = useState(""); const [novaCat, setNovaCat] = useState("");
  const ativas = fixas.filter((f: any) => f.ativo);
  const atualizar = async (id: string, valores: any) => {
    const { error } = await db().from("contas_fixas").update(valores).eq("id", id).eq("empresa_id", empresaId);
    if (error) erro(error); else onMudou();
  };
  async function adicionar(e: any) {
    e.preventDefault(); if (!novo.trim()) return;
    const cat = novaCat || cats.find((c: any) => norm(c.nome) === norm(novo))?.id || null;
    const ordem = (ativas.at(-1)?.ordem ?? 0) + 1;
    const { error } = await db().from("contas_fixas").insert({ empresa_id: empresaId, nome: novo.trim(), categoria_id: cat, ordem });
    if (error) erro(error); else { setNovo(""); setNovaCat(""); onMudou(); }
  }
  async function mover(i: number, d: number) {
    const a = ativas[i], b = ativas[i + d]; if (!a || !b) return;
    await atualizar(a.id, { ordem: b.ordem === a.ordem ? a.ordem + d : b.ordem });
    await atualizar(b.id, { ordem: a.ordem });
  }
  const inativas = fixas.filter((f: any) => !f.ativo);
  return <div className="space-y-4 text-sm">
    <div className="space-y-2">{ativas.map((f: any, i: number) => <div key={f.id} className="flex items-center gap-2">
      <div className="flex flex-col"><button type="button" className="text-slate-400 leading-none disabled:opacity-20" disabled={!i} onClick={() => mover(i, -1)}>▲</button>
        <button type="button" className="text-slate-400 leading-none disabled:opacity-20" disabled={i === ativas.length - 1} onClick={() => mover(i, 1)}>▼</button></div>
      <input defaultValue={f.nome} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== f.nome && atualizar(f.id, { nome: e.target.value.trim() })}
        className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2" />
      <select value={f.categoria_id ?? ""} onChange={(e) => atualizar(f.id, { categoria_id: e.target.value || null })} className="w-36 rounded-lg border border-slate-300 px-2 py-2 bg-white">
        <option value="">Categoria</option>{cats.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
      <button type="button" className="text-red-500 px-2" title="Remover da lista (o histórico fica)" onClick={() => confirm(`Remover "${f.nome}" da lista? Os pagamentos já feitos continuam no histórico.`) && atualizar(f.id, { ativo: false })}>✕</button>
    </div>)}</div>
    <form onSubmit={adicionar} className="flex gap-2 border-t border-slate-200 pt-4">
      <input placeholder="Nova conta fixa (ex.: Aluguel)" value={novo} onChange={(e) => setNovo(e.target.value)} className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2" />
      <select value={novaCat} onChange={(e) => setNovaCat(e.target.value)} className="w-36 rounded-lg border border-slate-300 px-2 py-2 bg-white">
        <option value="">Categoria</option>{cats.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
      <Btn>+ Adicionar</Btn></form>
    {inativas.length > 0 && <div className="text-xs text-slate-500">Removidas: {inativas.map((f: any) => <button key={f.id} type="button" className="underline mr-2" onClick={() => atualizar(f.id, { ativo: true })}>{f.nome} (voltar)</button>)}</div>}
    <p className="text-xs text-slate-500">As alterações são salvas na hora. Renomear não muda pagamentos já feitos.</p>
  </div>;
}
