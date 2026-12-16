import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, lerToken } from "@/lib/server/sessao";

const PUBLICAS = ["/login", "/api/auth/login", "/api/auth/primeiro-acesso", "/api/saude"];

export async function middleware(req: NextRequest) {
  const p = req.nextUrl.pathname;
  const logado = !!(await lerToken(req.cookies.get(COOKIE)?.value));
  if (PUBLICAS.includes(p)) return logado && p === "/login" ? NextResponse.redirect(new URL("/empresas", req.url)) : NextResponse.next();
  if (!logado) return p.startsWith("/api/") ? NextResponse.json({ error: { message: "Sessão expirada. Entre novamente." } }, { status: 401 }) : NextResponse.redirect(new URL("/login", req.url));
  if (p === "/") return NextResponse.redirect(new URL("/empresas", req.url));
  return NextResponse.next();
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|icons/).*)"] };
