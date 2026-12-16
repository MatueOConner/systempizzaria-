"use client";
import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { q, garantirFechamento } from "@/lib/data";
import { resumoDiario, sum, toC } from "@/lib/calc";
import { brl, dataBR, hojeISO } from "@/lib/format";
import { Btn, Card, Input, Money, Select, Modal, Th, Td, erro } from "@/components/ui";
import CalculadoraCartao from "@/components/CalculadoraCartao";
import { funcionarioDaCategoria } from "@/lib/pagFuncionario";
import { MODALIDADES, calcularTaxa, modalidade, pct, taxasDa, type Modalidade } from "@/lib/taxas";
import { fromC } from "@/lib/calc";

type Ent = { id: string; tipo: string; valor: string; referencia: string | null };
type Sai = { id: string; descricao: string; categoria_id: string | null; valor: string; forma_pagamento: string | null; origem: string | null; conta_pagar_id: string | null };

export default function FechamentoDiario() {
  const { empresa } = useEmpresa();
  const [data, setData] = useState(hojeISO());
  const [fid, setFid] = useState<string | null>(null);
  const [ent, setEnt] = useState<Ent[]>([]);
  const [sai, setSai] = useState<Sai[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [edit, setEdit] = useState<{ tabela: "entradas" | "saidas" | "pagamentos_funcionarios"; reg: any } | null>(null);
  const [ultimos, setUltimos] = useState<any[]>([]);
  const [funcs, setFuncs] = useState<any[]>([]);
  const [pags, setPags] = useState<any[]>([]);   // pagamentos a funcionários neste dia

  const carregar = useCallback(async () => {
    const s = db();
    const f = await q<any>(s.from("fechamentos_diarios").select("id").eq("empresa_id", empresa!.id).eq("data", data).maybeSingle());
    setFid(f?.id ?? null);
    if (f) {
      setEnt(await q<Ent[]>(s.from("entradas").select("*").eq("empresa_id", empresa!.id).eq("fechamento_id", f.id).order("created_at")));
      setSai(await q<Sai[]>(s.from("saidas").select("*").eq("empresa_id", empresa!.id).eq("fechamento_id", f.id).order("created_at")));
    } else { setEnt([]); setSai([]); }
    setPags(await q<any[]>(s.from("pagamentos_funcionarios").select("*").eq("empresa_id", empresa!.id).eq("data", data).order("created_at")));
    setUltimos(await q<any[]>(s.from("fechamentos_diarios").select("data").eq("empresa_id", empresa!.id).order("data", { ascending: false }).limit(10)));
  }, [empresa, data]);
  useEffect(() => { carregar().catch(erro); }, [carregar]);
  useEffect(() => { db().from("funcionarios").select("id,nome,ativo").eq("empresa_id", empresa!.id).then(({ data }) => setFuncs(data ?? [])); }, [empresa]);
  useEffect(() => { db().from("categorias").select("*").eq("empresa_id", empresa!.id).eq("tipo", "saida").order("nome").then(({ data }) => setCats(data ?? [])); }, [empresa]);

  const r = resumoDiario(ent as any, sai);
  const taxas = taxasDa(empresa as any);
  const nomeCat = (id: string | null) => cats.find((c) => c.id === id)?.nome ?? "";

  async function adicionar(tipo: string, valor: string, referencia: string) {
    try {
      const f = fid ?? (await garantirFechamento(empresa!.id, data));
      const { error } = await db().from("entradas").insert({ empresa_id: empresa!.id, fechamento_id: f, tipo, valor, referencia: referencia || null });
      if (error) throw error; carregar();
    } catch (e) { erro(e); }
  }
  /** Venda no cartão pela calculadora: grava o LÍQUIDO (venda − taxa) e guarda venda, taxa e modalidade. */
  async function adicionarCartao(mod: Modalidade, venda: string, referencia: string): Promise<boolean> {
    try {
      const m = MODALIDADES.find((x) => x.id === mod)!;
      const { liquido } = calcularTaxa(toC(venda), taxas[mod]);
      if (liquido <= 0) { alert("Valor muito baixo."); return false; }
      const f = fid ?? (await garantirFechamento(empresa!.id, data));
      const { error } = await db().from("entradas").insert({ empresa_id: empresa!.id, fechamento_id: f, tipo: m.tipo, valor: fromC(liquido),
        valor_bruto: venda, taxa_bp: taxas[mod], modalidade: mod, referencia: referencia || null });
      if (error) throw error; await carregar(); return true;
    } catch (e) { erro(e); return false; }
  }
  async function excluir(tabela: string, id: string, vinculo?: string | null) {
    if (vinculo) return alert("Esta saída veio de uma conta a pagar. Para removê-la, desmarque a conta como paga em Contas a Pagar.");
    if (!confirm("Excluir este lançamento?")) return;
    const { error } = await db().from(tabela).delete().eq("id", id).eq("empresa_id", empresa!.id);
    if (error) erro(error); else carregar();
  }

  const tp = { ent, r, adicionar, setEdit, excluir };
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3 no-print">
      <div><h1 className="text-2xl font-bold">Fechamento diário</h1><p className="text-slate-500 text-sm">{dataBR(data)}</p></div>
      <div className="flex gap-2 items-end">
        <Input type="date" value={data} onChange={(e: any) => e.target.value && setData(e.target.value)} />
        <Btn onClick={() => window.print()} disabled={!fid}>🖨 IMPRIMIR FECHAMENTO</Btn></div></div>

    <div className="no-print grid xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
    <div className="space-y-6 min-w-0">
      <div className="grid lg:grid-cols-3 gap-4">
        <Tabela {...tp} titulo="DINHEIRO" tipos={["dinheiro"]} />
        <Tabela {...tp} titulo="CARTÃO" tipos={["debito", "credito"]} />
        <Tabela {...tp} titulo="PIX" tipos={["pix"]} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="RESUMO DO FECHAMENTO" cor="var(--pl-total)"><table className="w-full text-sm"><tbody>
          <tr style={{ background: "var(--pl-data)" }}><Td>DATA</Td><Td r>{dataBR(data)}</Td></tr>
          <tr><Td>DINHEIRO</Td><Td r>{brl(r.dinheiro)}</Td></tr>
          <tr><Td>CARTÃO</Td><Td r>{brl(r.cartao)}</Td></tr>
          <tr><Td>PIX</Td><Td r>{brl(r.pix)}</Td></tr>
          <tr className="font-bold text-base" style={{ background: "var(--pl-total)" }}><Td>TOTAL</Td><Td r>{brl(r.totalEntradas)}</Td></tr></tbody></table></Card>

        <SaidasCard className="lg:col-span-2" sai={sai} cats={cats} nomeCat={nomeCat} total={r.totalSaidas} pags={pags} funcs={funcs}
          onAdd={async (s) => {
            try {
              // categoria "Pag <funcionário>": vai para a coluna PAG. <NOME>, não para as saídas
              const func = funcionarioDaCategoria(nomeCat(s.categoria_id), funcs);
              if (func) {
                const { error } = await db().from("pagamentos_funcionarios").insert({ empresa_id: empresa!.id, funcionario_id: func.id, data, valor: s.valor,
                  descricao: "Lançado no fechamento diário", forma_pagamento: null, origem: "caixa" });
                if (error) throw error; carregar(); return;
              }
              const dup = await q<any[]>(db().from("contas_pagar").select("nome").eq("empresa_id", empresa!.id).eq("status", "pago").eq("data_pagamento", data).eq("valor", s.valor));
              if (dup.length && !confirm(`Atenção: já existe conta paga hoje com o mesmo valor (${dup.map((d) => d.nome).join(", ")}). Ela já é descontada no resultado mensal. Lançar mesmo assim como saída?`)) return;
              const f = fid ?? (await garantirFechamento(empresa!.id, data));
              const { error } = await db().from("saidas").insert({ ...s, empresa_id: empresa!.id, fechamento_id: f }); if (error) throw error; carregar();
            } catch (e) { erro(e); }
          }}
          onEdit={(s) => s.conta_pagar_id ? alert("Saída vinculada a uma conta a pagar: edite pela tela Contas a Pagar.") : setEdit({ tabela: "saidas", reg: s })}
          onDel={(s) => excluir("saidas", s.id, s.conta_pagar_id)}
          onEditPag={(p) => setEdit({ tabela: "pagamentos_funcionarios" as any, reg: p })}
          onDelPag={(p) => excluir("pagamentos_funcionarios", p.id)} />
      </div>

      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-xl p-4 border border-slate-300" style={{ background: "var(--pl-total)" }}><div className="text-xs font-semibold">TOTAL ENT.</div><div className="text-2xl font-bold tabular-nums">{brl(r.totalEntradas)}</div></div>
        <div className="rounded-xl p-4 border border-slate-300" style={{ background: "var(--pl-saida)" }}><div className="text-xs font-semibold">TOTAL SAÍ.</div><div className="text-2xl font-bold tabular-nums">{brl(r.totalSaidas)}</div></div>
        <div className="caixa-preta rounded-xl p-4"><div className="text-xs font-semibold">LUCRO DIA</div><div className={`text-2xl font-bold tabular-nums ${r.resultado < 0 ? "text-red-400" : ""}`}>{brl(r.resultado)}</div></div>
      </div>

      <Card title="Fechamentos anteriores"><div className="flex flex-wrap gap-2">
        {ultimos.map((u) => <Btn key={u.data} v="outline" onClick={() => setData(u.data)}>{dataBR(u.data)}</Btn>)}
        {!ultimos.length && <span className="text-sm text-slate-500">Nenhum fechamento ainda.</span>}</div></Card>
    </div>
    <aside className="xl:sticky xl:top-6 order-first xl:order-none">
      <CalculadoraCartao taxas={taxas} entradas={ent} onAdicionar={adicionarCartao} />
    </aside>
    </div>

    {/* ---------- COMPROVANTE PARA IMPRESSÃO ---------- */}
    <div className="print-only"><div className="recibo">
      <div style={{ textAlign: "center", fontWeight: 700, marginBottom: 4 }}>{empresa!.nome_fantasia || empresa!.razao_social}</div>
      <table><tbody><tr><th>DATA</th><td className="v">{dataBR(data)}</td></tr></tbody></table>
      <table><thead><tr><th colSpan={2}>FECHAMENTO</th></tr></thead><tbody>
        <tr><td>DINHEIRO</td><td className="v">{brl(r.dinheiro)}</td></tr>
        <tr><td>CARTÃO</td><td className="v">{brl(r.cartao)}</td></tr>
        <tr><td>PIX</td><td className="v">{brl(r.pix)}</td></tr>
        <tr className="t"><td>TOTAL</td><td className="v">{brl(r.totalEntradas)}</td></tr></tbody></table>
      <table><thead><tr><th colSpan={2}>SAÍDAS</th></tr></thead><tbody>
        {sai.map((s) => <tr key={s.id}><td>{s.descricao}</td><td className="v">{brl(toC(s.valor))}</td></tr>)}
        {!sai.length && <tr><td colSpan={2}>—</td></tr>}
        <tr className="t"><td>TOTAL SAÍDAS</td><td className="v">{brl(r.totalSaidas)}</td></tr></tbody></table>
      <table><thead><tr><th colSpan={2}>RESUMO</th></tr></thead><tbody>
        <tr><td>DATA</td><td className="v">{dataBR(data)}</td></tr>
        <tr><td>TOTAL ENT.</td><td className="v">{brl(r.totalEntradas)}</td></tr>
        <tr><td>TOTAL SAÍ.</td><td className="v">{brl(r.totalSaidas)}</td></tr>
        <tr className="t"><td>LUCRO DIA</td><td className="v">{brl(r.resultado)}</td></tr></tbody></table>
    </div></div>

    <Modal open={!!edit} title="Editar lançamento" onClose={() => setEdit(null)}>
      {edit && <EditForm edit={edit} cats={cats} onSalvo={() => { setEdit(null); carregar(); }} empresaId={empresa!.id} taxas={taxas} />}</Modal>
  </div>;
}

/** Saídas do dia: só CATEGORIA + VALOR (a descrição é o nome da categoria). */
function SaidasCard({ sai, cats, nomeCat, total, onAdd, onEdit, onDel, className, pags, funcs, onEditPag, onDelPag }: any) {
  const nomeFunc = (id: string) => funcs.find((f: any) => f.id === id)?.nome ?? "Funcionário";
  const [cat, setCat] = useState(""); const [valor, setValor] = useState(""); const [k, setK] = useState(0);
  const add = (e: any) => {
    e.preventDefault();
    if (!cat) return alert("Escolha a categoria.");
    if (!valor) return alert("Informe o valor.");
    onAdd({ categoria_id: cat, descricao: nomeCat(cat), valor, forma_pagamento: null, origem: null });
    setValor(""); setK(k + 1);   // mantém a categoria escolhida para lançar várias seguidas
  };
  return <Card title="SAÍDAS DIÁRIAS" className={className} cor="var(--pl-saida)">
    <form onSubmit={add} className="flex gap-2 items-end mb-3">
      <Select value={cat} onChange={(e: any) => setCat(e.target.value)} className="flex-1 min-w-0"><option value="">Categoria</option>{cats.map((c: any) => { const f = funcionarioDaCategoria(c.nome, funcs); return <option key={c.id} value={c.id}>{c.nome}{f ? `  → coluna PAG. ${f.nome.toUpperCase()}` : ""}</option>; })}</Select>
      <Money key={k} value={valor} onChange={setValor} className="w-36" />
      <Btn>+</Btn>
    </form>
    <table className="w-full text-sm"><thead><tr><Th>Categoria</Th><Th r>Valor</Th><Th /></tr></thead><tbody>
      {sai.map((x: any) => { const c = nomeCat(x.categoria_id); return <tr key={x.id}>
        <Td>{c || x.descricao}
          {c && x.descricao && x.descricao !== c && <span className="block text-[11px] text-slate-400">{x.descricao}</span>}
          {x.conta_pagar_id && <span className="ml-2 text-[10px] bg-amber-100 text-amber-700 px-1 rounded">conta a pagar</span>}</Td>
        <Td r className="whitespace-nowrap">{brl(toC(x.valor))}</Td>
        <Td r className="whitespace-nowrap"><button className="text-slate-400 mr-2" onClick={() => onEdit(x)}>✎</button><button className="text-red-400" onClick={() => onDel(x)}>✕</button></Td></tr>; })}
      {!sai.length && <tr><Td className="text-slate-400">Nenhuma saída neste dia.</Td><Td /><Td /></tr>}
      <tr className="font-bold" style={{ background: "var(--pl-saida)" }}><Td>TOTAL DE SAÍDAS</Td><Td r>{brl(total)}</Td><Td /></tr></tbody></table>
    {pags.length > 0 && <div className="mt-4">
      <div className="text-xs font-semibold uppercase text-slate-500 mb-1">Pagamentos a funcionários hoje <span className="normal-case font-normal">(vão para a coluna PAG. do fechamento mensal — não somam nas saídas)</span></div>
      <table className="w-full text-sm"><tbody>
        {pags.map((p: any) => <tr key={p.id} style={{ background: "var(--pl-joao)" }}>
          <Td className="font-semibold">PAG. {nomeFunc(p.funcionario_id).toUpperCase()}</Td><Td r className="whitespace-nowrap font-semibold">{brl(toC(p.valor))}</Td>
          <Td r className="whitespace-nowrap"><button className="mr-2 opacity-70" onClick={() => onEditPag(p)}>✎</button><button className="text-red-700" onClick={() => onDelPag(p)}>✕</button></Td></tr>)}
      </tbody></table></div>}
  </Card>;
}

function EditForm({ edit, cats, onSalvo, empresaId, taxas }: any) {
  const [f, setF] = useState<any>({ ...edit.reg });
  const nomeDe = (id?: string | null) => cats.find((c: any) => c.id === id)?.nome ?? "";
  const calc = edit.tabela === "entradas" && !!f.modalidade;   // lançado pela calculadora de cartão
  const prev = calc && f.valor_bruto ? calcularTaxa(toC(f.valor_bruto), taxas[f.modalidade]) : null;
  async function salvar(e: any) {
    e.preventDefault();
    if (calc) {
      if (!f.valor_bruto || !prev || prev.liquido <= 0) return alert("Valor da venda inválido.");
      const m = MODALIDADES.find((x) => x.id === f.modalidade)!;
      const { error } = await db().from("entradas").update({ tipo: m.tipo, modalidade: m.id, valor_bruto: f.valor_bruto, taxa_bp: taxas[m.id], valor: fromC(prev.liquido), referencia: f.referencia })
        .eq("id", f.id).eq("empresa_id", empresaId);
      return error ? erro(error) : onSalvo();
    }
    if (!f.valor) return alert("Valor inválido.");
    if (edit.tabela === "pagamentos_funcionarios") {
      const { error } = await db().from("pagamentos_funcionarios").update({ valor: f.valor }).eq("id", f.id).eq("empresa_id", empresaId);
      return error ? erro(error) : onSalvo();
    }
    const campos = edit.tabela === "entradas" ? { tipo: f.tipo, valor: f.valor, referencia: f.referencia } :
      { categoria_id: f.categoria_id || null, valor: f.valor,
        descricao: !edit.reg.descricao || edit.reg.descricao === nomeDe(edit.reg.categoria_id) ? (nomeDe(f.categoria_id) || edit.reg.descricao || "Saída") : edit.reg.descricao };
    const { error } = await db().from(edit.tabela).update(campos).eq("id", f.id).eq("empresa_id", empresaId);
    if (error) erro(error); else onSalvo();
  }
  if (edit.tabela === "pagamentos_funcionarios") return <form onSubmit={salvar} className="space-y-3">
    <Money label="Valor do pagamento" value={f.valor} onChange={(v) => setF({ ...f, valor: v })} autoFocus />
    <p className="text-xs text-slate-500">Para trocar o funcionário ou a data, exclua e lance de novo.</p>
    <Btn className="w-full">Salvar</Btn></form>;
  if (calc) return <form onSubmit={salvar} className="space-y-3">
    <Select label="Modalidade" value={f.modalidade} onChange={(e: any) => setF({ ...f, modalidade: e.target.value })}>
      {MODALIDADES.map((m) => <option key={m.id} value={m.id}>{m.nome} ({pct(taxas[m.id])})</option>)}</Select>
    <Money label="Valor da venda" value={f.valor_bruto} onChange={(v) => setF({ ...f, valor_bruto: v })} />
    <Input label="Referência / comanda" value={f.referencia ?? ""} onChange={(e: any) => setF({ ...f, referencia: e.target.value })} />
    <p className="text-sm">Taxa: <b className="text-red-600">{prev ? brl(prev.taxa) : "—"}</b> · Entra no cartão: <b>{prev ? brl(prev.liquido) : "—"}</b></p>
    <Btn className="w-full">Salvar</Btn></form>;
  return <form onSubmit={salvar} className="space-y-3">
    {edit.tabela === "entradas" ? <>
      <Select label="Tipo" value={f.tipo} onChange={(e: any) => setF({ ...f, tipo: e.target.value })}><option value="dinheiro">Dinheiro</option><option value="debito">Cartão débito</option><option value="credito">Cartão crédito</option>{f.tipo === "cartao" && <option value="cartao">Cartão (não separado)</option>}<option value="pix">Pix</option></Select>
      <Input label="Referência / comanda" value={f.referencia ?? ""} onChange={(e: any) => setF({ ...f, referencia: e.target.value })} /></> : <>
      <Select label="Categoria" value={f.categoria_id ?? ""} onChange={(e: any) => setF({ ...f, categoria_id: e.target.value })}><option value="">—</option>{cats.map((c: any) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select></>}
    <Money label="Valor" value={f.valor} onChange={(v) => setF({ ...f, valor: v })} />
    <Btn className="w-full">Salvar</Btn></form>;
}

function Tabela({ titulo, tipos, ent, r, adicionar, setEdit, excluir }: any) {
    const [tipo, setTipo] = useState(tipos[0]); const [v, setV] = useState(""); const [ref, setRef] = useState(""); const [k, setK] = useState(0);
    const linhas = ent.filter((e: any) => tipos.includes(e.tipo) || (tipos.includes("debito") && e.tipo === "cartao"));  // "cartao" = não separado (importado)
    const add = (e: any) => { e.preventDefault(); if (!v) return alert("Informe um valor válido."); adicionar(tipo, v, ref); setV(""); setRef(""); setK(k + 1); };
    return <Card title={titulo} cor="var(--pl-cab)">
      {tipos.length > 1 ? <p className="text-sm text-slate-500 mb-3 rounded-lg border border-dashed border-slate-300 px-3 py-2"><span className="xl:hidden">Lance as vendas na <b>Calculadora de cartão</b> (acima).</span><span className="hidden xl:inline">Lance as vendas na <b>Calculadora de cartão</b> ao lado →</span> O valor entra aqui já sem a taxa.</p> :
      <form onSubmit={add} className="flex gap-2 items-end mb-3 flex-wrap">
        <Money key={k} value={v} onChange={setV} className="w-28" />
        <Input placeholder={tipos[0] === "dinheiro" ? "Comanda" : "Ref."} value={ref} onChange={(e: any) => setRef(e.target.value)} className="flex-1 min-w-[70px]" />
        <Btn>+</Btn></form>}
      <div className="max-h-72 overflow-auto"><table className="w-full text-sm"><tbody>
        {linhas.map((l: any, i: number) => <tr key={l.id}><Td className="text-slate-400 w-6">{i + 1}</Td>
          {tipos.length > 1 && <Td><span className={`text-xs px-2 py-0.5 rounded whitespace-nowrap ${l.tipo === "debito" ? "bg-sky-100 text-sky-700" : l.tipo === "credito" ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600"}`}>{modalidade(l.modalidade)?.nome ?? (l.tipo === "debito" ? "Débito" : l.tipo === "credito" ? "Crédito" : "Não separado")}</span>
            {l.valor_bruto && <div className="text-[11px] text-slate-400 mt-1 whitespace-nowrap" title="Valor da venda − taxa do banco">{brl(toC(l.valor_bruto))} − {pct(l.taxa_bp)}</div>}
            {l.referencia && <div className="text-[11px] text-slate-500 truncate max-w-[9rem]" title={l.referencia}>{l.referencia}</div>}</Td>}
          {tipos.length === 1 && <Td className="text-slate-500">{l.referencia}</Td>}<Td r className="whitespace-nowrap">{brl(toC(l.valor))}</Td>
          <Td r className="whitespace-nowrap"><button className="text-slate-400 hover:text-slate-700 mr-2" onClick={() => setEdit({ tabela: "entradas", reg: l })}>✎</button>
            <button className="text-red-400 hover:text-red-600" onClick={() => excluir("entradas", l.id)}>✕</button></Td></tr>)}
      </tbody></table></div>
      <div className="border-t mt-2 pt-2 text-sm space-y-1">
        {tipos.length > 1 && <><div className="flex justify-between"><span>Total débito</span><b className="tabular-nums">{brl(r.debito)}</b></div>
          <div className="flex justify-between"><span>Total crédito</span><b className="tabular-nums">{brl(r.credito)}</b></div>
          {r.cartaoNaoSeparado > 0 && <div className="flex justify-between text-slate-500"><span>Não separado (importado)</span><b className="tabular-nums">{brl(r.cartaoNaoSeparado)}</b></div>}</>}
        <div className="flex justify-between text-base"><span className="font-semibold">TOTAL</span><b className="tabular-nums">{brl(sum(linhas, (l: any) => l.valor))}</b></div></div>
    </Card>;
  }
