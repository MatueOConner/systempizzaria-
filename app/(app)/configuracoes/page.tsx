"use client";
import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db, auth } from "@/lib/db";
import { q } from "@/lib/data";
import { Btn, Card, Input, Select, Th, Td, erro } from "@/components/ui";
import FormEmpresa from "@/components/FormEmpresa";
import Link from "next/link";
import { MODALIDADES, calcularTaxa, lerPct, pct, taxasDa } from "@/lib/taxas";
import { brl } from "@/lib/format";

const TAB: Record<string, string> = { entradas: "Entrada", saidas: "Saída diária", contas_pagar: "Conta a pagar", pagamentos_funcionarios: "Pagamento funcionário",
  funcionarios: "Funcionário", fechamentos_diarios: "Fechamento", categorias: "Categoria", empresas: "Empresa", contas_bancarias: "Conta bancária", importacoes: "Importação" };
const ACAO: Record<string, string> = { INSERT: "Criou", UPDATE: "Alterou", DELETE: "Excluiu" };

export default function Configuracoes() {
  const { empresa, recarregar } = useEmpresa();
  const [cats, setCats] = useState<any[]>([]); const [bancos, setBancos] = useState<any[]>([]); const [aud, setAud] = useState<any[]>([]);
  const [nc, setNc] = useState({ nome: "", tipo: "saida" }); const [nb, setNb] = useState({ nome: "", banco: "" });
  const [senha, setSenha] = useState(""); const [atual, setAtual] = useState("");
  const E = empresa!.id;
  const [taxasTxt, setTaxasTxt] = useState<Record<string, string>>({});
  useEffect(() => { const t = taxasDa(empresa as any); setTaxasTxt(Object.fromEntries(MODALIDADES.map((m) => [m.id, (t[m.id] / 100).toString().replace(".", ",")]))); }, [empresa]);
  async function salvarTaxas(e: any) {
    e.preventDefault();
    const obj: Record<string, number> = {};
    for (const m of MODALIDADES) { const bp = lerPct(taxasTxt[m.id] ?? ""); if (bp === null) return alert(`Taxa inválida em ${m.nome}. Use, por exemplo, 1,4`); obj[m.id] = bp; }
    const { error } = await db().from("empresas").update({ taxas_cartao: obj }).eq("id", E);
    if (error) erro(error); else { alert("Taxas salvas. Valem para os próximos lançamentos; os já feitos não mudam."); recarregar(); }
  }

  const carregar = useCallback(async () => {
    const s = db();
    setCats(await q<any[]>(s.from("categorias").select("*").eq("empresa_id", E).order("tipo").order("nome")));
    setBancos(await q<any[]>(s.from("contas_bancarias").select("*").eq("empresa_id", E).order("nome")));
    setAud(await q<any[]>(s.from("auditoria").select("*").eq("empresa_id", E).order("em", { ascending: false }).limit(100)));
  }, [E]);
  useEffect(() => { carregar().catch(erro); }, [carregar]);

  async function addCat(e: any) { e.preventDefault(); if (!nc.nome) return; const { error } = await db().from("categorias").insert({ ...nc, empresa_id: E }); if (error) erro(error); setNc({ ...nc, nome: "" }); carregar(); }
  async function delCat(c: any) { if (!confirm(`Excluir categoria "${c.nome}"?`)) return; const { error } = await db().from("categorias").delete().eq("id", c.id).eq("empresa_id", E); if (error) alert("Não é possível excluir: a categoria já está em uso."); carregar(); }
  async function addBanco(e: any) { e.preventDefault(); if (!nb.nome) return; const { error } = await db().from("contas_bancarias").insert({ ...nb, empresa_id: E }); if (error) erro(error); setNb({ nome: "", banco: "" }); carregar(); }

  async function backup() {
    const s = db(); const tabs = ["fechamentos_diarios", "entradas", "saidas", "funcionarios", "pagamentos_funcionarios", "contas_pagar", "categorias", "contas_bancarias"];
    const out: any = { empresa, gerado_em: new Date().toISOString() };
    for (const t of tabs) {
      const all: any[] = []; let i = 0;
      while (true) { const page = await q<any[]>(s.from(t).select("*").eq("empresa_id", E).range(i, i + 999)); all.push(...page); if (page.length < 1000) break; i += 1000; }
      out[t] = all;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    a.download = `backup-${(empresa!.nome_fantasia || empresa!.razao_social).replace(/\W+/g, "_")}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  }
  async function trocarSenha(e: any) { e.preventDefault(); if (senha.length < 8) return alert("Use pelo menos 8 caracteres."); const r: any = await auth.trocarSenha(atual, senha); if (r.error) alert(r.error.message ?? r.error); else { alert("Senha alterada."); setSenha(""); setAtual(""); } }

  return <div className="space-y-6">
    <h1 className="text-2xl font-bold">Configurações</h1>
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Dados da empresa"><FormEmpresa inicial={empresa!} onSalvo={() => { alert("Empresa atualizada."); recarregar(); }} /></Card>
      <div className="space-y-4">
        <Card title="Categorias">
          <form onSubmit={addCat} className="flex gap-2 mb-3"><Input placeholder="Nova categoria" value={nc.nome} onChange={(e: any) => setNc({ ...nc, nome: e.target.value })} className="flex-1" />
            <Select value={nc.tipo} onChange={(e: any) => setNc({ ...nc, tipo: e.target.value })}><option value="saida">Saída diária</option><option value="conta">Conta a pagar</option></Select><Btn>+</Btn></form>
          {["saida", "conta"].map((t) => <div key={t} className="mb-2"><div className="text-xs uppercase text-slate-500 mb-1">{t === "saida" ? "Saídas diárias" : "Contas a pagar"}</div>
            <div className="flex flex-wrap gap-1">{cats.filter((c) => c.tipo === t).map((c) => <span key={c.id} className="text-sm bg-slate-100 rounded px-2 py-1">{c.nome} <button onClick={() => delCat(c)} className="text-slate-400 ml-1">×</button></span>)}</div></div>)}
        </Card>
        <Card title="Contas bancárias">
          <p className="text-xs text-slate-500 mb-2">Base para a futura conciliação bancária e controle de saldo por conta.</p>
          <form onSubmit={addBanco} className="flex gap-2 mb-2"><Input placeholder="Nome (ex.: Conta PJ)" value={nb.nome} onChange={(e: any) => setNb({ ...nb, nome: e.target.value })} className="flex-1" />
            <Input placeholder="Banco" value={nb.banco} onChange={(e: any) => setNb({ ...nb, banco: e.target.value })} className="w-32" /><Btn>+</Btn></form>
          {bancos.map((b) => <div key={b.id} className="text-sm py-1">{b.nome} <span className="text-slate-400">{b.banco}</span></div>)}
        </Card>
        <Card title="Taxas da maquininha (cartão)">
          <form onSubmit={salvarTaxas} className="space-y-2">
            {MODALIDADES.map((m) => { const bp = lerPct(taxasTxt[m.id] ?? ""); const ex = bp !== null ? calcularTaxa(10000, bp).liquido : null;
              return <div key={m.id} className="flex items-center gap-3">
                <span className="w-28 text-sm font-medium">{m.nome}</span>
                <Input value={taxasTxt[m.id] ?? ""} onChange={(e: any) => setTaxasTxt({ ...taxasTxt, [m.id]: e.target.value })} className="w-20" inputMode="decimal" />
                <span className="text-sm text-slate-500">% → R$ 100,00 vira {ex !== null ? brl(ex) : "—"}</span></div>; })}
            <div className="flex items-center justify-between pt-2"><span className="text-xs text-slate-500">Padrão: débito 2%, crédito 4%, Infinite DEB 1,4%, Infinite CRÉ 3%.</span><Btn>Salvar taxas</Btn></div>
          </form>
        </Card>
        <Card title="Importar planilha antiga">
          <p className="text-sm text-slate-600 mb-3">Traga os meses das planilhas de Excel para o sistema, com prévia e opção de desfazer.</p>
          <Link href="/importar" className="inline-block px-3 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white">Abrir importação</Link>
        </Card>
        <Card title="Segurança e backup">
          <form onSubmit={trocarSenha} className="flex flex-wrap gap-2 mb-3"><Input type="password" placeholder="Senha atual" value={atual} onChange={(e: any) => setAtual(e.target.value)} className="flex-1" /><Input type="password" placeholder="Nova senha (mín. 8)" value={senha} onChange={(e: any) => setSenha(e.target.value)} className="flex-1" /><Btn>Alterar senha</Btn></form>
          <Btn v="outline" onClick={() => backup().catch(erro)}>Baixar backup completo desta empresa (JSON)</Btn>
        </Card>
      </div>
    </div>
    <Card title="Histórico de alterações (últimas 100)"><div className="overflow-auto max-h-96"><table className="w-full text-sm">
      <thead><tr><Th>Quando</Th><Th>Ação</Th><Th>Registro</Th><Th>Detalhe</Th></tr></thead>
      <tbody>{aud.map((a) => { const d = a.depois ?? a.antes ?? {}; return <tr key={a.id}><Td className="whitespace-nowrap">{new Date(a.em).toLocaleString("pt-BR")}</Td><Td>{ACAO[a.acao]}</Td><Td>{TAB[a.tabela] ?? a.tabela}</Td>
        <Td className="text-slate-500">{d.descricao || d.nome || d.referencia || d.tipo || ""}{d.valor ? ` · R$ ${String(d.valor).replace(".", ",")}` : ""}{a.acao === "UPDATE" && a.antes?.valor !== a.depois?.valor && a.antes?.valor ? ` (antes R$ ${String(a.antes.valor).replace(".", ",")})` : ""}</Td></tr>; })}</tbody></table></div></Card>
  </div>;
}
