import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { pool, transacao } from "@/lib/server/pool";
import { COOKIE, criarToken, opcoesCookie } from "@/lib/server/sessao";

/**
 * Cria o PRIMEIRO usuário do sistema. Só funciona enquanto não existe nenhum usuário
 * e exige o código definido na variável CODIGO_PRIMEIRO_ACESSO (configurada no Render).
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const r = await pool.query("select count(*)::int n from usuarios");
  return NextResponse.json({ necessario: r.rows[0].n === 0 });
}

export async function POST(req: Request) {
  const { codigo, email, senha, nome } = await req.json().catch(() => ({}));
  const esperado = process.env.CODIGO_PRIMEIRO_ACESSO;
  if (!esperado || codigo !== esperado) return NextResponse.json({ error: "Código de primeiro acesso inválido." }, { status: 403 });
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "E-mail inválido." }, { status: 400 });
  if (!senha || String(senha).length < 8) return NextResponse.json({ error: "A senha precisa ter pelo menos 8 caracteres." }, { status: 400 });
  try {
    const id = await transacao(null, async (c) => {
      await c.query("lock table usuarios in exclusive mode");
      const n = await c.query("select count(*)::int n from usuarios");
      if (n.rows[0].n > 0) throw new Error("ja_existe");
      const r = await c.query("insert into usuarios (email, nome, senha_hash) values ($1, $2, $3) returning id", [String(email).trim().toLowerCase(), nome || null, await bcrypt.hash(String(senha), 12)]);
      return r.rows[0].id as string;
    });
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE, await criarToken(id), opcoesCookie);
    return res;
  } catch (e: any) {
    if (e.message === "ja_existe") return NextResponse.json({ error: "O primeiro acesso já foi feito. Use a tela de login." }, { status: 403 });
    throw e;
  }
}
