import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { pool } from "@/lib/server/pool";
import { COOKIE, criarToken, opcoesCookie } from "@/lib/server/sessao";

export const dynamic = "force-dynamic";
const tentativas = new Map<string, { n: number; ate: number }>();
const HASH_FALSO = bcrypt.hashSync("senha-inexistente", 12); // evita revelar se o e-mail existe

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const t = tentativas.get(ip);
  if (t && t.n >= 5 && t.ate > Date.now()) return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos." }, { status: 429 });
  const { email, senha } = await req.json().catch(() => ({}));
  const r = email ? await pool.query("select id, senha_hash from usuarios where lower(email) = lower($1)", [String(email).trim()]) : { rows: [] };
  const ok = await bcrypt.compare(String(senha ?? ""), r.rows[0]?.senha_hash ?? HASH_FALSO);
  if (!ok || !r.rows[0]) {
    const n = (t && t.ate > Date.now() ? t.n : 0) + 1;
    tentativas.set(ip, { n, ate: Date.now() + 10 * 60_000 });
    return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 401 });
  }
  tentativas.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await criarToken(r.rows[0].id), opcoesCookie);
  return res;
}
