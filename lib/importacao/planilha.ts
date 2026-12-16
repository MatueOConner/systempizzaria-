/**
 * Leitor das planilhas antigas de FECHAMENTO (uma aba por mês, ex.: "DEZ 25", "OUT 26").
 * Funciona no navegador e no Node (usa só a biblioteca xlsx). Não grava nada: gera um
 * pacote normalizado que o usuário confere na prévia antes de importar.
 *
 * Regras combinadas com o dono (dez/2026):
 *  - Linha de dia: DATA | DINHEIRO | CARTÃO | PIX | [Pag João] | [IFOOD] | SAIDAS | TOTAL.
 *  - CARTÃO sem separação débito/crédito → tipo "cartao" (não separado).
 *  - IFOOD (coluna diária ou linha "Ifood" com o repasse do mês) → PIX "iFood (repasse)".
 *  - Linha com texto no lugar do dinheiro (ex.: "Linshalm") → PIX com essa referência.
 *  - Data fora do mês da aba (erro de digitação) → mesmo dia, no mês da aba (com aviso).
 *  - Tabela de contas do mês (abaixo dos dias): cada "nome + valor" vira conta paga no último dia.
 *    A linha "PAGAMENTOS" é pagamento ao João; se a aba tiver a coluna diária "Pag João",
 *    vale a coluna diária e "PAGAMENTOS" é ignorada (é o mesmo dinheiro).
 *  - Tabela lateral "GÁS" (dez/25–abr/26) → contas pagas de gás (na data, ou no último dia).
 *  - Tabela lateral "UBER" → ignorada (já está na conta "Uber João" do mês).
 */
import * as XLSX from "xlsx";

export type TipoEntrada = "dinheiro" | "cartao" | "pix";
export type DiaImportado = { data: string; entradas: { tipo: TipoEntrada; valor: string; referencia: string | null }[]; saidas: { descricao: string; valor: string }[] };
export type PagamentoImportado = { funcionario: string; data: string; valor: string; descricao: string };
export type ContaImportada = { nome: string; categoria: string; valor: string; data: string };
export type MesImportado = {
  aba: string; ano: number; mes: number;
  dias: DiaImportado[]; pagamentos: PagamentoImportado[]; contas: ContaImportada[];
  brutoPlanilha: number | null;   // célula vermelha da planilha, em centavos
  resultadoPlanilha: number | null;
  avisos: string[];
};
export type PacoteImportacao = { versao: 1; arquivo: string; meses: MesImportado[]; avisos: string[] };

const MESES: Record<string, number> = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
const NOMES = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** número da planilha → centavos (arredonda resíduos de ponto flutuante do Excel) */
export const cent = (v: number) => Math.round(v * 100);
export const dec = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const ultimoDia = (a: number, m: number) => new Date(a, m, 0).getDate();
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();

function serialParaData(n: number): { y: number; m: number; d: number } | null {
  if (typeof n !== "number" || n < 30000 || n > 70000) return null;
  const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000);   // sistema de datas 1900 do Excel
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const CATEGORIAS: [RegExp, string][] = [
  [/TRAFEGO/, "Tráfego pago"], [/MARKETING/, "Marketing"], [/ENERGIA|LUZ|CELESC/, "Energia"],
  [/UNIFIQUE|INTERNET/, "Internet"], [/^GAS|GÁS/, "Gás"], [/AGUA|SAMAE|CASAN/, "Água"], [/ALUGUEL/, "Aluguel"],
  [/ALIMENTOS|FORNECEDOR|DISTRIBUIDORA/, "Fornecedores"],
];
export const categoriaDaConta = (nome: string) => CATEGORIAS.find(([re]) => re.test(norm(nome)))?.[1] ?? "Outros pagamentos";

export function lerPlanilha(dados: ArrayBuffer | Uint8Array, arquivo: string): PacoteImportacao {
  const wb = XLSX.read(dados, { type: "array", cellFormula: true, cellDates: false });
  const pacote: PacoteImportacao = { versao: 1, arquivo, meses: [], avisos: [] };

  for (const nomeAba of wb.SheetNames) {
    const m = /^\s*([A-Za-zÇç]{3})\w*\s*(\d{2,4})\s*$/.exec(nomeAba);
    const mes = m ? MESES[norm(m[1])] : undefined;
    if (!m || !mes) { pacote.avisos.push(`Aba "${nomeAba}" ignorada: o nome não é um mês (ex.: "OUT 26").`); continue; }
    const ano = m[2].length === 2 ? 2000 + +m[2] : +m[2];
    const ws = wb.Sheets[nomeAba];
    const cel = (r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
    const val = (r: number, c: number) => { const x = cel(r, c); return x?.f ? undefined : x?.v; };   // ignora fórmulas
    const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
    const fim = ultimoDia(ano, mes);
    const out: MesImportado = { aba: nomeAba, ano, mes, dias: [], pagamentos: [], contas: [], brutoPlanilha: null, resultadoPlanilha: null, avisos: [] };

    // ---- cabeçalho (linha com "DATA") ----
    let hr = -1, cData = -1;
    for (let r = range.s.r; r <= Math.min(range.e.r, 10) && hr < 0; r++)
      for (let c = range.s.c; c <= range.e.c; c++) if (typeof val(r, c) === "string" && norm(String(val(r, c))) === "DATA") { hr = r; cData = c; break; }
    if (hr < 0) { pacote.avisos.push(`Aba "${nomeAba}" ignorada: cabeçalho DATA não encontrado.`); continue; }
    const col: Record<string, number> = {}; const iFoodCols: number[] = [];
    let ultimaColTabela = cData;
    for (let c = cData + 1; c <= range.e.c; c++) {
      const h = val(hr, c); if (typeof h !== "string") { if (Object.keys(col).includes("TOTAL")) break; continue; }
      const n = norm(h);
      if (n === "DINHEIRO") col.DINHEIRO = c; else if (n === "CARTAO") col.CARTAO = c; else if (n === "PIX") col.PIX = c;
      else if (n === "IFOOD") iFoodCols.push(c); else if (n.startsWith("SAIDA")) col.SAIDAS = c; else if (n === "TOTAL") { col.TOTAL = c; ultimaColTabela = c; break; }
      else if (/PAG/.test(n) && /JOAO/.test(n)) col.JOAO = c;
    }
    if (col.DINHEIRO === undefined || col.PIX === undefined || col.SAIDAS === undefined) { pacote.avisos.push(`Aba "${nomeAba}" ignorada: faltam colunas DINHEIRO/PIX/SAIDAS.`); continue; }

    // ---- linhas de dias ----
    const porData = new Map<string, DiaImportado>();
    const dia = (d: string) => { let x = porData.get(d); if (!x) porData.set(d, (x = { data: d, entradas: [], saidas: [] })); return x; };
    const num = (r: number, c?: number) => { if (c === undefined) return 0; const v = val(r, c); return typeof v === "number" && v > 0 ? cent(v) : 0; };
    let ultimaLinhaDia = hr;
    for (let r = hr + 1; r <= range.e.r; r++) {
      const dt = serialParaData(val(r, cData) as number);
      if (!dt) continue;
      ultimaLinhaDia = r;
      let d = dt.d;
      if (dt.m !== mes || dt.y !== ano) {
        d = Math.min(dt.d, fim);
        out.avisos.push(`Data ${String(dt.d).padStart(2, "0")}/${String(dt.m).padStart(2, "0")}/${dt.y} (linha ${r + 1}) fora do mês da aba: lançada em ${String(d).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}.`);
      }
      const data = iso(ano, mes, d);
      const textoDinheiro = val(r, col.DINHEIRO);
      const x = dia(data);
      if (typeof textoDinheiro === "string" && textoDinheiro.trim()) {
        // linha especial (ex.: "Linshalm"): o valor está no PIX
        const v = num(r, col.PIX) + num(r, col.CARTAO);
        if (v) x.entradas.push({ tipo: "pix", valor: dec(v), referencia: textoDinheiro.trim() });
        out.avisos.push(`Linha ${r + 1}: "${textoDinheiro.trim()}" lançado como PIX de R$ ${dec(v).replace(".", ",")} em ${data.split("-").reverse().join("/")}.`);
      } else {
        const din = num(r, col.DINHEIRO), car = num(r, col.CARTAO), pix = num(r, col.PIX);
        if (din) x.entradas.push({ tipo: "dinheiro", valor: dec(din), referencia: "Importado da planilha" });
        if (car) x.entradas.push({ tipo: "cartao", valor: dec(car), referencia: "Importado da planilha" });
        if (pix) x.entradas.push({ tipo: "pix", valor: dec(pix), referencia: "Importado da planilha" });
      }
      for (const c of iFoodCols) { const v = num(r, c); if (v) x.entradas.push({ tipo: "pix", valor: dec(v), referencia: "iFood (repasse)" }); }
      const s = num(r, col.SAIDAS); if (s) x.saidas.push({ descricao: "Saídas do dia (importado da planilha)", valor: dec(s) });
      const j = num(r, col.JOAO); if (j) out.pagamentos.push({ funcionario: "João", data, valor: dec(j), descricao: "Importado da planilha" });
    }

    // ---- abaixo dos dias: repasse iFood do mês + tabela de contas ----
    let pagamentosLinha = 0;
    for (let r = ultimaLinhaDia + 1; r <= range.e.r; r++) {
      let c = range.s.c;
      while (c <= ultimaColTabela) {
        const rot = val(r, c);
        if (typeof rot !== "string" || !rot.trim()) { c++; continue; }
        // procura o valor numérico à direita, antes do próximo texto
        let v = 0, k = c + 1;
        for (; k <= ultimaColTabela + 1; k++) {
          const x = val(r, k);
          if (typeof x === "string" && x.trim()) break;
          if (typeof x === "number") { v = cent(x); k++; break; }
        }
        const nome = rot.trim(); const n = norm(nome);
        if (n === "IFOOD") { if (v) dia(iso(ano, mes, fim)).entradas.push({ tipo: "pix", valor: dec(v), referencia: "iFood (repasse mensal)" }); }
        else if (n === "PAGAMENTOS") pagamentosLinha += v;
        else if (v > 0) out.contas.push({ nome, categoria: categoriaDaConta(nome), valor: dec(v), data: iso(ano, mes, fim) });
        c = k;
      }
    }
    if (pagamentosLinha) {
      if (out.pagamentos.length) out.avisos.push(`Linha PAGAMENTOS (R$ ${dec(pagamentosLinha).replace(".", ",")}) ignorada: a aba já tem a coluna diária Pag João.`);
      else out.pagamentos.push({ funcionario: "João", data: iso(ano, mes, fim), valor: dec(pagamentosLinha), descricao: "PAGAMENTOS do mês (importado da planilha)" });
    }

    // ---- tabelas laterais (à direita de TOTAL): GÁS vira conta; UBER é ignorada ----
    for (let c = ultimaColTabela + 1; c <= range.e.c; c++) {
      const titulo = val(hr, c); if (typeof titulo !== "string") continue;
      const t = norm(titulo);
      if (t === "UBER") { out.avisos.push(`Tabela lateral UBER ignorada (já consta como conta "Uber João" do mês).`); continue; }
      if (t !== "GAS") { out.avisos.push(`Tabela lateral "${titulo}" ignorada.`); continue; }
      let cVal = -1;
      for (let k = c; k <= range.e.c; k++) if (typeof val(hr + 1, k) === "string" && norm(String(val(hr + 1, k))) === "VALOR") cVal = k;
      if (cVal < 0) continue;
      for (let r = hr + 2; r <= range.e.r; r++) {
        const v = val(r, cVal); if (typeof v !== "number" || v <= 0) continue;
        const dt = serialParaData(val(r, c) as number);
        const data = dt && dt.m === mes && dt.y === ano ? iso(ano, mes, dt.d) : iso(ano, mes, fim);
        out.contas.push({ nome: "Gás", categoria: "Gás", valor: dec(cent(v)), data });
      }
    }

    // ---- números da própria planilha, para conferência ----
    for (const addr of Object.keys(ws)) {
      if (addr[0] === "!") continue;
      const x = ws[addr] as XLSX.CellObject; if (!x.f || typeof x.v !== "number") continue;
      const f = x.f.replace(/\s/g, "").toUpperCase();
      if (/^SUM\(C(\d+):[DEF]\1\)$/.test(f)) out.brutoPlanilha = cent(x.v);                         // faturamento bruto (vermelho)
      else if (/^SUM\([HI]3:[HI]2\d\)(-[HI]2\d)*$/.test(f)) out.resultadoPlanilha = cent(x.v);       // total/resultado do mês
    }

    out.dias = [...porData.values()].filter((d) => d.entradas.length || d.saidas.length).sort((a, b) => a.data.localeCompare(b.data));
    pacote.meses.push(out);
  }
  pacote.meses.sort((a, b) => a.ano - b.ano || a.mes - b.mes);
  return pacote;
}

/** Totais de um mês do pacote (centavos), para a prévia. */
export function totaisMes(m: MesImportado) {
  const soma = (xs: { valor: string }[]) => xs.reduce((s, x) => s + Math.round(Number(x.valor) * 100), 0);
  const ent = m.dias.flatMap((d) => d.entradas);
  const dinheiro = soma(ent.filter((e) => e.tipo === "dinheiro")), cartao = soma(ent.filter((e) => e.tipo === "cartao")), pix = soma(ent.filter((e) => e.tipo === "pix"));
  const saidas = soma(m.dias.flatMap((d) => d.saidas)), joao = soma(m.pagamentos), contas = soma(m.contas);
  const bruto = dinheiro + cartao + pix;
  return { dias: m.dias.length, dinheiro, cartao, pix, bruto, saidas, joao, contas, resultado: bruto - saidas - joao - contas };
}
export const nomeMes = (m: MesImportado) => `${NOMES[m.mes]}/${String(m.ano).slice(2)}`;
