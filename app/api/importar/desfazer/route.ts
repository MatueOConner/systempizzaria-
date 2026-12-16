import { NextResponse } from "next/server";
import { transacao } from "@/lib/server/pool";
import { usuarioDaRequisicao } from "@/lib/server/usuario";
import { Recusado, mensagem } from "@/lib/server/erros";

/** Remove TUDO que uma importação criou (e só isso), numa transação. Lançamentos feitos à mão ficam. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const u = await usuarioDaRequisicao();
  if (!u) return NextResponse.json({ error: { message: "Sessão expirada." } }, { status: 401 });
  try {
    const { importacao_id } = await req.json();
    const r = await transacao(u.id, async (c) => {
      const imp = (await c.query("select empresa_id, desfeita_em from importacoes where id = $1 for update", [importacao_id])).rows[0];
      if (!imp || !u.empresas.has(imp.empresa_id)) throw new Recusado("Importação não encontrada");
      if (imp.desfeita_em) throw new Recusado("Esta importação já foi desfeita");
      const E = imp.empresa_id, n: Record<string, number> = {};
      for (const t of ["saidas", "entradas", "pagamentos_funcionarios", "contas_pagar"])
        n[t] = (await c.query(`delete from ${t} where empresa_id = $1 and importacao_id = $2`, [E, importacao_id])).rowCount ?? 0;
      // fechamentos criados pela importação: remove os que ficaram vazios; os que receberam lançamentos à mão ficam
      n.fechamentos = (await c.query(`delete from fechamentos_diarios f where f.empresa_id = $1 and f.importacao_id = $2
        and not exists (select 1 from entradas e where e.fechamento_id = f.id) and not exists (select 1 from saidas s where s.fechamento_id = f.id)`, [E, importacao_id])).rowCount ?? 0;
      await c.query("update fechamentos_diarios set importacao_id = null where empresa_id = $1 and importacao_id = $2", [E, importacao_id]);
      await c.query("update importacoes set desfeita_em = now() where id = $1", [importacao_id]);
      return n;
    });
    return NextResponse.json({ data: r, error: null });
  } catch (e) {
    return NextResponse.json({ data: null, error: { message: mensagem(e) } }, { status: e instanceof Recusado ? 400 : 500 });
  }
}
