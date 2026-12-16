import { SignJWT, jwtVerify } from "jose";

export const COOKIE = "sessao";
const chave = () => new TextEncoder().encode(process.env.SESSION_SECRET || "");
export const DURACAO_H = 12;

export async function criarToken(userId: string) {
  return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt()
    .setExpirationTime(`${DURACAO_H}h`).sign(chave());
}
export async function lerToken(token?: string): Promise<string | null> {
  if (!token || !process.env.SESSION_SECRET) return null;
  try { const { payload } = await jwtVerify(token, chave()); return payload.sub ?? null; } catch { return null; }
}
export const opcoesCookie = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: DURACAO_H * 3600 };
