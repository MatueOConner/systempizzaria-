import { NextResponse } from "next/server";
import { usuarioDaRequisicao } from "@/lib/server/usuario";
export const dynamic = "force-dynamic";
export async function GET() {
  const u = await usuarioDaRequisicao();
  return u ? NextResponse.json({ email: u.email }) : NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
}
