import { cookies } from "next/headers";
import { COOKIE, lerToken } from "./sessao";
import { pool } from "./pool";

/** Usuário logado + empresas a que ele tem acesso. null se não estiver logado. */
export async function usuarioDaRequisicao() {
  const id = await lerToken(cookies().get(COOKIE)?.value);
  if (!id) return null;
  const r = await pool.query("select u.id, u.email, coalesce(array_agg(eu.empresa_id) filter (where eu.empresa_id is not null), '{}') as empresas from usuarios u left join empresa_usuarios eu on eu.user_id = u.id where u.id = $1 group by u.id", [id]);
  if (!r.rows[0]) return null;
  return { id: r.rows[0].id as string, email: r.rows[0].email as string, empresas: new Set<string>(r.rows[0].empresas) };
}
