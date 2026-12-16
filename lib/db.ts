"use client";
/**
 * Cliente de dados do navegador. Monta a consulta e envia para /api/db,
 * onde o servidor valida a sessão e a empresa antes de tocar no banco.
 * Uso: await db().from("saidas").select("*").eq("empresa_id", id).order("created_at")
 */
type Res<T = any> = { data: T; error: { message: string } | null };

async function post(url: string, body: any): Promise<Res> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.status === 401 && typeof window !== "undefined") { window.location.href = "/login"; }
    return await r.json();
  } catch { return { data: null, error: { message: "Sem conexão com o servidor. Verifique a internet e tente novamente." } }; }
}

class Consulta implements PromiseLike<Res> {
  private b: any;
  private modo: "lista" | "single" | "maybe" = "lista";
  constructor(table: string) { this.b = { table, op: "select", filters: [], order: [] }; }
  select(columns = "*") { this.b.columns = columns; return this; }
  insert(values: any) { this.b.op = "insert"; this.b.values = values; return this; }
  upsert(values: any, o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) { Object.assign(this.b, { op: "upsert", values, ...o }); return this; }
  update(values: any) { this.b.op = "update"; this.b.values = values; return this; }
  delete() { this.b.op = "delete"; return this; }
  private f(c: string, o: string, v: any) { this.b.filters.push([c, o, v]); return this; }
  eq(c: string, v: any) { return v === null ? this.f(c, "is", null) : this.f(c, "eq", v); }
  neq(c: string, v: any) { return this.f(c, "neq", v); }
  gt(c: string, v: any) { return this.f(c, "gt", v); }
  gte(c: string, v: any) { return this.f(c, "gte", v); }
  lt(c: string, v: any) { return this.f(c, "lt", v); }
  lte(c: string, v: any) { return this.f(c, "lte", v); }
  in(c: string, v: any[]) { return this.f(c, "in", v); }
  order(c: string, o: { ascending?: boolean } = {}) { this.b.order.push([c, o.ascending !== false]); return this; }
  limit(n: number) { this.b.limit = n; return this; }
  range(a: number, z: number) { this.b.range = [a, z]; return this; }
  single() { this.modo = "single"; return this; }
  maybeSingle() { this.modo = "maybe"; return this; }
  private async run(): Promise<Res> {
    const r = await post("/api/db", this.b);
    if (r.error || this.modo === "lista") return r;
    const rows = r.data ?? [];
    if (rows.length > 1 || (this.modo === "single" && rows.length === 0))
      return { data: null, error: { message: rows.length ? "Mais de um registro encontrado" : "Registro não encontrado" } };
    return { data: rows[0] ?? null, error: null };
  }
  then<A = Res, B = never>(ok?: ((v: Res) => A | PromiseLike<A>) | null, err?: ((e: any) => B | PromiseLike<B>) | null) { return this.run().then(ok, err); }
}

const cliente = {
  from: (t: string) => new Consulta(t),
  rpc: (name: string, args: any) => post("/api/rpc", { name, args }),
};
export const db = () => cliente;

export const auth = {
  entrar: (email: string, senha: string) => post("/api/auth/login", { email, senha }),
  sair: () => post("/api/auth/logout", {}),
  trocarSenha: (atual: string, nova: string) => post("/api/auth/senha", { atual, nova }),
  primeiroAcesso: (d: { codigo: string; email: string; senha: string; nome?: string }) => post("/api/auth/primeiro-acesso", d),
};
