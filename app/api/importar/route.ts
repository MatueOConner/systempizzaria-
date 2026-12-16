import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { transacao } from "@/lib/server/pool";
import { usuarioDaRequisicao } from "@/lib/server/usuario";
import { Recusado, mensagem } from "@/lib/server/erros";

/**
 * Importa meses de planilhas antigas para UMA empresa, numa única transação:
 * ou entra tudo, ou nada. Nunca sobrescreve: dias que já têm lançamentos no sistema são pulados,
 * e pagamentos/contas idênticos a um JÁ CADASTRADO antes (mesma data, nome e valor) não são duplicados.
 * Linhas iguais dentro do próprio arquivo (ex.: 5 compras de gás de R$ 140 no mesmo dia) entram todas.
 */
export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/, VALOR = /^\d{1,10}\.\d{2}$/;
const TIPOS = new Set(["dinheiro", "cartao", "pix"]);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const txt = (s: any, max = 200) => (typeof s === "string" && s.trim() ? s.trim().slice(0, max) : null);
function valor(v: any) { if (typeof v !== "string" || !VALOR.test(v) || Number(v) <= 0) throw new Recusado(`Valor inválido: ${v}`); return v; }
function data(d: any) { if (typeof d !== "string" || !DATA.test(d) || isNaN(Date.parse(d))) throw new Recusado(`Data inválida: ${d}`); return d; }

export async function POST(req: Request) {
  const u = await usuarioDaRequisicao();
  if (!u) return NextResponse.json({ error: { message: "Sessão expirada." } }, { status: 401 });
  try {
    const { empresa_id, arquivo, meses } = await req.json();
    if (!u.empresas.has(empresa_id)) throw new Recusado("Empresa não permitida");
    if (!Array.isArray(meses) || !meses.length || meses.length > 60) throw new Recusado("Nenhum mês para importar");
    const hash = createHash("sha256").update(JSON.stringify(meses)).digest("hex");

    const resumo = await transacao(u.id, async (c) => {
      const dup = await c.query("select criada_em from importacoes where empresa_id = $1 and hash = $2 and desfeita_em is null", [empresa_id, hash]);
      if (dup.rows[0]) throw new Recusado(`Estes meses já foram importados em ${new Date(dup.rows[0].criada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Para importar de novo, desfaça a importação anterior.`);
      const imp = (await c.query("insert into importacoes (empresa_id, arquivo, hash) values ($1, $2, $3) returning id", [empresa_id, txt(arquivo) ?? "planilha", hash])).rows[0].id;

      // funcionários e categorias da empresa (cria o que faltar)
      const funcs = (await c.query("select id, nome from funcionarios where empresa_id = $1", [empresa_id])).rows;
      const funcionario = async (nome: string) => {
        let f = funcs.find((x) => norm(x.nome) === norm(nome));
        if (!f) { f = (await c.query("insert into funcionarios (empresa_id, nome) values ($1, $2) returning id, nome", [empresa_id, nome])).rows[0]; funcs.push(f); }
        return f.id as string;
      };
      const cats = (await c.query("select id, nome, tipo from categorias where empresa_id = $1", [empresa_id])).rows;
      const categoria = async (nome: string, tipo: "conta" | "saida") => {
        let k = cats.find((x) => x.tipo === tipo && norm(x.nome) === norm(nome));
        if (!k) { k = (await c.query("insert into categorias (empresa_id, nome, tipo) values ($1, $2, $3) returning id, nome, tipo", [empresa_id, nome, tipo])).rows[0]; cats.push(k); }
        return k.id as string;
      };
      const catSaida = await categoria("Outras despesas", "saida");

      const r = { meses: 0, dias: 0, entradas: 0, saidas: 0, pagamentos: 0, contas: 0, diasPulados: [] as string[], repetidosIgnorados: 0 };
      for (const m of meses) {
        r.meses++;
        if (!Array.isArray(m.dias) || m.dias.length > 31) throw new Recusado("Mês inválido");
        for (const d of m.dias) {
          const dt = data(d.data);
          const ex = (await c.query(`select f.id, (select count(*) from entradas e where e.fechamento_id = f.id) + (select count(*) from saidas s where s.fechamento_id = f.id) as n
                                     from fechamentos_diarios f where f.empresa_id = $1 and f.data = $2`, [empresa_id, dt])).rows[0];
          if (ex && Number(ex.n) > 0) { r.diasPulados.push(dt); continue; }
          const fid = ex?.id ?? (await c.query("insert into fechamentos_diarios (empresa_id, data, importacao_id) values ($1, $2, $3) returning id", [empresa_id, dt, imp])).rows[0].id;
          for (const e of (d.entradas ?? []).slice(0, 50)) {
            if (!TIPOS.has(e.tipo)) throw new Recusado(`Tipo inválido: ${e.tipo}`);
            await c.query("insert into entradas (empresa_id, fechamento_id, tipo, valor, referencia, importacao_id) values ($1,$2,$3,$4,$5,$6)", [empresa_id, fid, e.tipo, valor(e.valor), txt(e.referencia), imp]);
            r.entradas++;
          }
          for (const s of (d.saidas ?? []).slice(0, 50)) {
            await c.query("insert into saidas (empresa_id, fechamento_id, descricao, categoria_id, valor, forma_pagamento, origem, importacao_id) values ($1,$2,$3,$4,$5,null,'caixa',$6)",
              [empresa_id, fid, txt(s.descricao) ?? "Saídas do dia", catSaida, valor(s.valor), imp]);
            r.saidas++;
          }
          r.dias++;
        }
        for (const p of (m.pagamentos ?? []).slice(0, 200)) {
          const fid = await funcionario(txt(p.funcionario, 80) ?? "João");
          const dt = data(p.data), v = valor(p.valor);
          const igual = await c.query("select 1 from pagamentos_funcionarios where empresa_id=$1 and funcionario_id=$2 and data=$3 and valor=$4 and importacao_id is distinct from $5", [empresa_id, fid, dt, v, imp]);
          if (igual.rowCount) { r.repetidosIgnorados++; continue; }
          await c.query("insert into pagamentos_funcionarios (empresa_id, funcionario_id, data, valor, descricao, forma_pagamento, origem, importacao_id) values ($1,$2,$3,$4,$5,null,'banco',$6)",
            [empresa_id, fid, dt, v, txt(p.descricao), imp]);
          r.pagamentos++;
        }
        for (const k of (m.contas ?? []).slice(0, 200)) {
          const nome = txt(k.nome, 120) ?? "Conta", dt = data(k.data), v = valor(k.valor);
          const igual = await c.query("select 1 from contas_pagar where empresa_id=$1 and lower(nome)=lower($2) and vencimento=$3 and valor=$4 and importacao_id is distinct from $5", [empresa_id, nome, dt, v, imp]);
          if (igual.rowCount) { r.repetidosIgnorados++; continue; }
          await c.query(`insert into contas_pagar (empresa_id, nome, categoria_id, descricao, valor, vencimento, data_pagamento, status, origem, importacao_id)
                         values ($1,$2,$3,$4,$5,$6,$6,'pago',null,$7)`, [empresa_id, nome, await categoria(txt(k.categoria, 60) ?? "Outros pagamentos", "conta"), `Importado da planilha (${txt(m.aba, 20) ?? ""})`, v, dt, imp]);
          r.contas++;
        }
      }
      await c.query("update importacoes set resumo = $1 where id = $2", [JSON.stringify(r), imp]);
      return { id: imp, ...r };
    });
    return NextResponse.json({ data: resumo, error: null });
  } catch (e) {
    return NextResponse.json({ data: null, error: { message: mensagem(e) } }, { status: e instanceof Recusado ? 400 : 500 });
  }
}
