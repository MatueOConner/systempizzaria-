import { Pool, types, type PoolClient } from "pg";

// DATE volta como texto "AAAA-MM-DD" (sem fuso); NUMERIC já volta como texto (precisão exata)
types.setTypeParser(1082, (v) => v);

const g = globalThis as any;
export const pool: Pool = g.__pool ?? (g.__pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
}));

/** Executa fn numa transação, com o usuário registrado para o histórico de alterações. */
export async function transacao<T>(userId: string | null, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    if (userId) await c.query("select set_config('app.user_id', $1, true)", [userId]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally { c.release(); }
}
