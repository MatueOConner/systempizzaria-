import { NextResponse } from "next/server";
import { transacao } from "@/lib/server/pool";
import { usuarioDaRequisicao } from "@/lib/server/usuario";
import { Recusado, mensagem } from "@/lib/server/erros";

export const dynamic = "force-dynamic";

// Operações que mexem em mais de uma tabela de uma vez (executadas numa transação no banco)
const FUNCOES: Record<string, { sql: string; args: string[] }> = {
  marcar_conta_paga: { sql: "select marcar_conta_paga($1::uuid, $2::date, $3::boolean)", args: ["p_conta", "p_data", "p_lancar_saida"] },
  desmarcar_conta_paga: { sql: "select desmarcar_conta_paga($1::uuid)", args: ["p_conta"] },
};

export async function POST(req: Request) {
  const u = await usuarioDaRequisicao();
  if (!u) return NextResponse.json({ data: null, error: { message: "Sessão expirada." } }, { status: 401 });
  try {
    const { name, args = {} } = await req.json();
    const f = FUNCOES[name];
    if (!f) throw new Recusado("Função não permitida");
    await transacao(u.id, async (c) => {
      const conta = await c.query("select empresa_id from contas_pagar where id = $1 for update", [args.p_conta]);
      if (!conta.rows[0] || !u.empresas.has(conta.rows[0].empresa_id)) throw new Recusado("Conta não encontrada");
      await c.query(f.sql, f.args.map((a) => args[a] ?? null));
    });
    return NextResponse.json({ data: null, error: null });
  } catch (e) {
    return NextResponse.json({ data: null, error: { message: mensagem(e) } }, { status: e instanceof Recusado ? 403 : 400 });
  }
}
