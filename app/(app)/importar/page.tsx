"use client";
import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "@/lib/empresa";
import { db } from "@/lib/db";
import { q } from "@/lib/data";
import { lerPlanilha, totaisMes, nomeMes, type PacoteImportacao } from "@/lib/importacao/planilha";
import { brl, dataBR } from "@/lib/format";
import { Btn, Card, Th, Td, erro } from "@/components/ui";

async function post(url: string, body: any) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}

export default function Importar() {
  const { empresa } = useEmpresa();
  const nomeEmpresa = empresa!.nome_fantasia || empresa!.razao_social;
  const [pacote, setPacote] = useState<PacoteImportacao | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [aberto, setAberto] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const [historico, setHistorico] = useState<any[]>([]);

  const carregarHistorico = useCallback(async () => {
    setHistorico(await q<any[]>(db().from("importacoes").select("*").eq("empresa_id", empresa!.id).order("criada_em", { ascending: false })));
  }, [empresa]);
  useEffect(() => { carregarHistorico().catch(erro); }, [carregarHistorico]);

  async function escolher(e: any) {
    const f: File | undefined = e.target.files?.[0]; if (!f) return;
    e.target.value = "";   // permite escolher o mesmo arquivo de novo
    setResultado(null);
    try {
      const p = lerPlanilha(new Uint8Array(await f.arrayBuffer()), f.name);
      if (!p.meses.length) return alert("Nenhuma aba de mês encontrada nesta planilha.\n" + p.avisos.join("\n"));
      setPacote(p); setMarcados(new Set(p.meses.map((m) => m.aba)));
    } catch (x) { erro(x); }
  }

  async function importar() {
    if (!pacote) return;
    const meses = pacote.meses.filter((m) => marcados.has(m.aba));
    if (!meses.length) return alert("Marque ao menos um mês.");
    if (!confirm(`Importar ${meses.length} mês(es) para "${nomeEmpresa}"?\n\nDias que já têm lançamentos no sistema serão pulados. Você pode desfazer depois.`)) return;
    setEnviando(true);
    const r = await post("/api/importar", { empresa_id: empresa!.id, arquivo: pacote.arquivo, meses });
    setEnviando(false);
    if (r.error) return alert(r.error.message);
    setResultado(r.data); setPacote(null); carregarHistorico();
  }

  async function desfazer(h: any) {
    if (!confirm(`Desfazer a importação de "${h.arquivo}" (${new Date(h.criada_em).toLocaleString("pt-BR")})?\n\nTodos os lançamentos criados por ela serão removidos. Lançamentos feitos à mão não são afetados.`)) return;
    const r = await post("/api/importar/desfazer", { importacao_id: h.id });
    if (r.error) return alert(r.error.message);
    alert(`Importação desfeita: ${r.data.entradas} entradas, ${r.data.saidas} saídas, ${r.data.pagamentos_funcionarios} pagamentos e ${r.data.contas_pagar} contas removidos.`);
    carregarHistorico();
  }

  const Delta = ({ a, b }: { a: number; b: number | null }) => b === null ? <span className="text-slate-400">–</span> :
    a === b ? <span className="text-emerald-600" title="Igual à planilha">✓</span> : <span className="text-amber-600" title="Diferença em relação à planilha">{a - b > 0 ? "+" : ""}{brl(a - b)}</span>;

  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold">Importar planilha antiga</h1>
      <p className="text-sm text-slate-500">Os meses entram na empresa <b>{nomeEmpresa}</b>. Para outra empresa, use “Trocar empresa” antes.</p></div>

    <Card title="1. Escolha o arquivo (.xlsx)">
      <input type="file" accept=".xlsx,.xls" onChange={escolher} className="text-sm" />
      <p className="text-xs text-slate-400 mt-2">O arquivo é lido no seu navegador; nada é gravado até você confirmar.</p>
    </Card>

    {pacote && <Card title={`2. Confira os números — ${pacote.arquivo}`} right={<span className="text-xs text-slate-500">✓ = igual à planilha</span>}>
      {pacote.avisos.map((a, i) => <p key={i} className="text-xs text-amber-700">⚠ {a}</p>)}
      <div className="overflow-auto"><table className="w-full text-sm">
        <thead><tr><Th /><Th>Mês</Th><Th r>Dias</Th><Th r>Dinheiro</Th><Th r>Cartão</Th><Th r>Pix</Th><Th r>Fat. bruto</Th><Th r>Planilha</Th><Th r>Saídas</Th><Th r>João</Th><Th r>Contas</Th><Th r>Resultado</Th><Th r>Planilha</Th></tr></thead>
        <tbody>{pacote.meses.map((m) => { const t = totaisMes(m); const on = marcados.has(m.aba); return [
          <tr key={m.aba} className={on ? "" : "opacity-40"}>
            <Td><input type="checkbox" checked={on} onChange={() => { const s = new Set(marcados); on ? s.delete(m.aba) : s.add(m.aba); setMarcados(s); }} /></Td>
            <Td><button className="underline decoration-dotted" onClick={() => setAberto(aberto === m.aba ? null : m.aba)}>{nomeMes(m)}</button>{m.avisos.length > 0 && <span className="ml-1 text-amber-600" title="Ver avisos">⚠</span>}</Td>
            <Td r>{t.dias}</Td><Td r>{brl(t.dinheiro)}</Td><Td r>{brl(t.cartao)}</Td><Td r>{brl(t.pix)}</Td>
            <Td r className="font-bold text-red-600">{brl(t.bruto)}</Td><Td r><Delta a={t.bruto} b={m.brutoPlanilha} /></Td>
            <Td r>{brl(t.saidas)}</Td><Td r>{brl(t.joao)}</Td><Td r>{brl(t.contas)}</Td>
            <Td r className="font-semibold">{brl(t.resultado)}</Td><Td r><Delta a={t.resultado} b={m.resultadoPlanilha} /></Td>
          </tr>,
          aberto === m.aba && <tr key={m.aba + "-d"}><td colSpan={13} className="bg-slate-50 px-6 py-3 text-xs space-y-1">
            {m.avisos.map((a, i) => <div key={i} className="text-amber-700">⚠ {a}</div>)}
            <div><b>Contas pagas:</b> {m.contas.length ? m.contas.map((c) => `${c.nome} (${c.categoria}) ${brl(Math.round(+c.valor * 100))} em ${dataBR(c.data)}`).join(" · ") : "nenhuma"}</div>
            <div><b>Pagamentos ao João:</b> {m.pagamentos.length ? m.pagamentos.map((p) => `${dataBR(p.data)} ${brl(Math.round(+p.valor * 100))}`).join(" · ") : "nenhum"}</div>
            <div className="text-slate-500">Diferença no resultado = gás que a planilha não descontava (dez–abr) ou pagamentos diários do João no lugar da linha PAGAMENTOS (out).</div>
          </td></tr>]; })}</tbody>
      </table></div>
      <div className="flex justify-between items-center mt-4 flex-wrap gap-2">
        <p className="text-xs text-slate-500">Cartão sem débito/crédito entra como “não separado”. Saídas entram como um lançamento por dia. Contas entram como pagas no último dia do mês.</p>
        <Btn onClick={importar} disabled={enviando}>{enviando ? "Importando…" : `3. Importar ${marcados.size} mês(es) para ${nomeEmpresa}`}</Btn>
      </div>
    </Card>}

    {resultado && <Card title="Importação concluída">
      <p className="text-sm">{resultado.dias} dias, {resultado.entradas} entradas, {resultado.saidas} saídas, {resultado.pagamentos} pagamentos e {resultado.contas} contas importados.</p>
      {resultado.diasPulados.length > 0 && <p className="text-sm text-amber-700 mt-1">Dias pulados porque já tinham lançamentos no sistema: {resultado.diasPulados.map(dataBR).join(", ")}</p>}
      {resultado.repetidosIgnorados > 0 && <p className="text-sm text-amber-700 mt-1">{resultado.repetidosIgnorados} pagamento(s)/conta(s) iguais aos já cadastrados foram ignorados.</p>}
      <p className="text-sm text-slate-500 mt-2">Confira em Fechamento mensal, Relatórios e Dashboard.</p>
    </Card>}

    <Card title="Importações feitas">
      <table className="w-full text-sm"><thead><tr><Th>Quando</Th><Th>Arquivo</Th><Th>Conteúdo</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody>{historico.map((h) => <tr key={h.id}><Td>{new Date(h.criada_em).toLocaleString("pt-BR")}</Td><Td>{h.arquivo}</Td>
          <Td className="text-slate-500">{h.resumo?.meses} meses · {h.resumo?.dias} dias · {h.resumo?.contas} contas</Td>
          <Td>{h.desfeita_em ? <span className="text-slate-400">Desfeita em {new Date(h.desfeita_em).toLocaleString("pt-BR")}</span> : <span className="text-emerald-600">Ativa</span>}</Td>
          <Td r>{!h.desfeita_em && <Btn v="danger" onClick={() => desfazer(h)}>Desfazer</Btn>}</Td></tr>)}
          {!historico.length && <tr><Td className="text-slate-400">Nenhuma importação ainda.</Td></tr>}</tbody></table>
    </Card>
  </div>;
}
