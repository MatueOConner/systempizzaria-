import { NextResponse } from "next/server";
import { pool } from "@/lib/server/pool";

/** Usado pelo Render: o servidor novo só recebe acessos depois de responder 200 aqui. */
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const r = await pool.query("select count(*)::int as n from schema_migrations");
    return NextResponse.json({ ok: true, versao: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? "local", migracoes: r.rows[0].n });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
