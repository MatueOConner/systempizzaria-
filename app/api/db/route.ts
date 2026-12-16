import { NextResponse } from "next/server";
import { transacao } from "@/lib/server/pool";
import { usuarioDaRequisicao } from "@/lib/server/usuario";
import { Recusado, mensagem } from "@/lib/server/erros";

/**
 * API única de dados. Toda consulta passa por aqui e o servidor GARANTE que:
 *  - só tabelas conhecidas são acessadas (usuários e senhas nunca);
 *  - toda leitura/alteração de dados financeiros está presa a uma empresa do usuário logado;
 *  - inserções só podem ser feitas em empresas do usuário;
 *  - valores vão sempre como parâmetros (sem SQL injection).
 */
export const dynamic = "force-dynamic";

const POR_EMPRESA = new Set(["categorias", "contas_bancarias", "funcionarios", "fechamentos_diarios", "entradas", "saidas", "pagamentos_funcionarios", "contas_pagar", "auditoria", "importacoes", "contas_fixas"]);
const SO_LEITURA = new Set(["auditoria", "importacoes"]);
const OPS: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
const PROTEGIDAS = new Set(["id", "empresa_id", "owner_id", "created_at", "importacao_id"]);
const ID = /^[a-z_][a-z0-9_]*$/;

const id = (s: string) => { if (typeof s !== "string" || !ID.test(s)) throw new Recusado(`Campo inválido: ${s}`); return `"${s}"`; };

export async function POST(req: Request) {
  const u = await usuarioDaRequisicao();
  if (!u) return NextResponse.json({ data: null, error: { message: "Sessão expirada. Entre novamente." } }, { status: 401 });
  let b: any;
  try { b = await req.json(); } catch { return NextResponse.json({ data: null, error: { message: "Requisição inválida" } }, { status: 400 }); }

  try {
    const { table, op = "select" } = b;
    if (!POR_EMPRESA.has(table) && table !== "empresas") throw new Recusado("Tabela não permitida");
    if (SO_LEITURA.has(table) && op !== "select") throw new Recusado("Somente leitura");
    const T = id(table);
    const params: any[] = [];
    const p = (v: any) => { params.push(v); return `$${params.length}`; };
    const minhas = [...u.empresas];

    // ----- filtros -----
    const where: string[] = [];
    let empresaFiltrada: string | null = null;
    for (const [col, o, val] of (b.filters ?? []) as [string, string, any][]) {
      if (o === "in") { if (!Array.isArray(val)) throw new Recusado("Filtro inválido"); where.push(`${id(col)} = any(${p(val)})`); continue; }
      if (o === "is") { if (val !== null) throw new Recusado("Filtro inválido"); where.push(`${id(col)} is null`); continue; }
      if (!OPS[o]) throw new Recusado("Filtro inválido");
      where.push(`${id(col)} ${OPS[o]} ${p(val)}`);
      if (col === "empresa_id" && o === "eq") empresaFiltrada = val;
      if (table === "empresas" && col === "id" && o === "eq") empresaFiltrada = val;
    }

    // ----- isolamento entre empresas -----
    if (table === "empresas") {
      if (op === "select") where.push(`"id" = any(${p(minhas)})`);
      else if (op === "update") { if (!empresaFiltrada || !u.empresas.has(empresaFiltrada)) throw new Recusado("Empresa não permitida"); }
      else if (op !== "insert") throw new Recusado("Operação não permitida");
    } else if (op === "insert" || op === "upsert") {
      const linhas = Array.isArray(b.values) ? b.values : [b.values];
      for (const l of linhas) if (!l || !u.empresas.has(l.empresa_id)) throw new Recusado("Empresa não permitida");
    } else {
      if (!empresaFiltrada || !u.empresas.has(empresaFiltrada)) throw new Recusado("Empresa não permitida");
    }

    // ----- colunas de retorno -----
    const cols = !b.columns || b.columns === "*" ? "*" : String(b.columns).split(",").map((c) => id(c.trim())).join(",");
    const W = where.length ? ` where ${where.join(" and ")}` : "";
    let sql: string;

    if (op === "select") {
      const ord = ((b.order ?? []) as [string, boolean][]).map(([c, asc]) => `${id(c)} ${asc === false ? "desc" : "asc"}`);
      sql = `select ${cols} from ${T}${W}${ord.length ? ` order by ${ord.join(",")}` : ""}`;
      if (Number.isInteger(b.limit)) sql += ` limit ${Math.min(b.limit, 5000)}`;
      if (Array.isArray(b.range)) { const [a, z] = b.range.map(Number); if (!Number.isInteger(a) || !Number.isInteger(z)) throw new Recusado("Intervalo inválido"); sql += ` offset ${a} limit ${Math.min(z - a + 1, 5000)}`; }
    } else if (op === "insert" || op === "upsert") {
      const linhas: any[] = Array.isArray(b.values) ? b.values : [b.values];
      linhas.forEach((l) => { delete l.importacao_id; if (table === "empresas") { delete l.id; delete l.owner_id; } });
      const chaves = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
      const valores = linhas.map((l) => `(${chaves.map((k) => p(l[k] ?? null)).join(",")})`).join(",");
      sql = `insert into ${T} (${chaves.map(id).join(",")}) values ${valores}`;
      if (op === "upsert") {
        const alvo = String(b.onConflict ?? "id").split(",").map((c) => id(c.trim())).join(",");
        sql += b.ignoreDuplicates ? ` on conflict (${alvo}) do nothing`
          : ` on conflict (${alvo}) do update set ${chaves.filter((k) => !PROTEGIDAS.has(k)).map((k) => `${id(k)} = excluded.${id(k)}`).join(",")}`;
      }
      sql += ` returning ${cols}`;
    } else if (op === "update") {
      if (!where.length) throw new Recusado("Alteração sem filtro");
      const sets = Object.entries(b.values ?? {}).filter(([k]) => !PROTEGIDAS.has(k)).map(([k, v]) => `${id(k)} = ${p(v)}`);
      if (!sets.length) throw new Recusado("Nada para alterar");
      sql = `update ${T} set ${sets.join(",")}${W} returning ${cols}`;
    } else if (op === "delete") {
      if (!where.some((w) => w.startsWith('"id"') || w.startsWith('"conta_pagar_id"'))) throw new Recusado("Exclusão precisa indicar o registro");
      sql = `delete from ${T}${W} returning ${cols}`;
    } else throw new Recusado("Operação não permitida");

    const rows = await transacao(u.id, async (c) => (await c.query(sql, params)).rows);
    return NextResponse.json({ data: rows, error: null });
  } catch (e: any) {
    return NextResponse.json({ data: null, error: { message: mensagem(e), code: e?.code } }, { status: e instanceof Recusado ? 403 : 400 });
  }
}

