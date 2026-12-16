import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { pool } from "@/lib/server/pool";
import { usuarioDaRequisicao } from "@/lib/server/usuario";

export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const u = await usuarioDaRequisicao();
  if (!u) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const { atual, nova } = await req.json().catch(() => ({}));
  if (!nova || String(nova).length < 8) return NextResponse.json({ error: "A nova senha precisa ter pelo menos 8 caracteres." }, { status: 400 });
  const r = await pool.query("select senha_hash from usuarios where id = $1", [u.id]);
  if (!(await bcrypt.compare(String(atual ?? ""), r.rows[0].senha_hash))) return NextResponse.json({ error: "Senha atual incorreta." }, { status: 400 });
  await pool.query("update usuarios set senha_hash = $1 where id = $2", [await bcrypt.hash(String(nova), 12), u.id]);
  return NextResponse.json({ ok: true });
}
