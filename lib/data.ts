import { db } from "./db";
import type { DadosPeriodo } from "./calc";

async function q<T>(p: PromiseLike<{ data: T | null; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}
export { q };

/** Carrega tudo que compõe o resultado de um período [ini, fim] de UMA empresa. */
export async function carregarPeriodo(empresa: string, ini: string, fim: string): Promise<DadosPeriodo> {
  const s = db();
  const fechamentos = await q<any[]>(s.from("fechamentos_diarios").select("id,data").eq("empresa_id", empresa).gte("data", ini).lte("data", fim).order("data"));
  const ids = fechamentos.map((f) => f.id);
  const [entradas, saidas, pagamentos, contasPagas, contasPendentes] = await Promise.all([
    ids.length ? q<any[]>(s.from("entradas").select("fechamento_id,tipo,valor").eq("empresa_id", empresa).in("fechamento_id", ids)) : [],
    ids.length ? q<any[]>(s.from("saidas").select("fechamento_id,valor,origem,conta_pagar_id,descricao,categoria_id").eq("empresa_id", empresa).in("fechamento_id", ids)) : [],
    q<any[]>(s.from("pagamentos_funcionarios").select("funcionario_id,data,valor,origem").eq("empresa_id", empresa).gte("data", ini).lte("data", fim)),
    q<any[]>(s.from("contas_pagar").select("id,valor,origem,nome,categoria_id,data_pagamento,vencimento").eq("empresa_id", empresa).eq("status", "pago").gte("data_pagamento", ini).lte("data_pagamento", fim)),
    q<any[]>(s.from("contas_pagar").select("id,valor,vencimento,nome,categoria_id").eq("empresa_id", empresa).eq("status", "pendente").gte("vencimento", ini).lte("vencimento", fim)),
  ]);
  return { fechamentos, entradas, saidas, pagamentos, contasPagas, contasPendentes };
}

/** Garante que exista o fechamento do dia e devolve o id. */
export async function garantirFechamento(empresa: string, data: string): Promise<string> {
  const s = db();
  await s.from("fechamentos_diarios").upsert({ empresa_id: empresa, data }, { onConflict: "empresa_id,data", ignoreDuplicates: true });
  const r = await q<any>(s.from("fechamentos_diarios").select("id").eq("empresa_id", empresa).eq("data", data).single());
  return r.id;
}
