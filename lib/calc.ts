// Todas as contas são feitas em CENTAVOS (inteiros) para evitar erros de arredondamento.
// O banco guarda NUMERIC(14,2); aqui convertemos para inteiro antes de somar.

export const toC = (v: unknown): number => {
  if (v === null || v === undefined || v === "") return 0;
  const s = String(v).trim();
  const neg = s.startsWith("-");
  const [i, d = ""] = s.replace("-", "").split(".");
  const c = parseInt(i || "0", 10) * 100 + parseInt((d + "00").slice(0, 2), 10);
  return neg ? -c : c;
};
export const fromC = (c: number): string => {
  const neg = c < 0; const a = Math.abs(c);
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
};
export const sum = <T,>(arr: T[], f: (x: T) => unknown) => arr.reduce((s, x) => s + toC(f(x)), 0);

/** Converte texto digitado no formato brasileiro ("1.234,56") para "1234.56". */
export function parseBRL(txt: string): string | null {
  const s = txt.replace(/[R$\s]/g, "").replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const c = toC(s);
  return c > 0 ? fromC(c) : null;
}

export type Entrada = { tipo: "dinheiro" | "debito" | "credito" | "cartao" | "pix"; valor: string };  // "cartao" = não separado (dados importados)
export type Saida = { valor: string; origem?: string | null; conta_pagar_id?: string | null };

/** Fechamento diário: Resultado = Entradas − Saídas */
export function resumoDiario(entradas: Entrada[], saidas: Saida[]) {
  const by = (t: string) => sum(entradas.filter((e) => e.tipo === t), (e) => e.valor);
  const dinheiro = by("dinheiro"), debito = by("debito"), credito = by("credito"), cartaoNaoSeparado = by("cartao"), pix = by("pix");
  const cartao = debito + credito + cartaoNaoSeparado;
  const totalEntradas = dinheiro + cartao + pix;
  const totalSaidas = sum(saidas, (s) => s.valor);
  return { dinheiro, debito, credito, cartaoNaoSeparado, cartao, pix, totalEntradas, totalSaidas, resultado: totalEntradas - totalSaidas };
}

export type DadosPeriodo = {
  fechamentos: { id: string; data: string }[];
  entradas: (Entrada & { fechamento_id: string })[];
  saidas: (Saida & { fechamento_id: string })[];
  pagamentos: { funcionario_id: string; data: string; valor: string; origem: string }[];
  contasPagas: { id: string; valor: string; origem: string | null }[];       // pagas no período
  contasPendentes: { id: string; valor: string; vencimento: string }[];    // pendentes com vencimento no período
};

/**
 * Resultado mensal:
 *   Faturamento bruto = Dinheiro + Cartão + Pix (nunca desconta nada)
 *   Realizado = Bruto − Saídas diárias − Pagamentos de funcionários − Contas pagas*
 *   Projetado = Realizado − Contas pendentes
 * (*) contas pagas que também foram lançadas nas saídas do dia (vínculo conta_pagar_id)
 *     NÃO são descontadas de novo.
 */
export function resultadoPeriodo(d: DadosPeriodo) {
  const r = resumoDiario(d.entradas, d.saidas);
  const vinculadas = new Set(d.saidas.map((s) => s.conta_pagar_id).filter(Boolean));
  const contasPagasNaoVinc = d.contasPagas.filter((c) => !vinculadas.has(c.id));
  const totalFuncionarios = sum(d.pagamentos, (p) => p.valor);
  const totalContasPagas = sum(contasPagasNaoVinc, (c) => c.valor);
  const totalContasPagasBruto = sum(d.contasPagas, (c) => c.valor);
  const totalContasPendentes = sum(d.contasPendentes, (c) => c.valor);
  const faturamentoBruto = r.totalEntradas;
  const realizado = faturamentoBruto - r.totalSaidas - totalFuncionarios - totalContasPagas;

  // Caixa físico x banco: movimento do período (não é lucro)
  const saiCaixa = (o?: string | null) => o === "caixa";
  const caixaFisico = r.dinheiro
    - sum(d.saidas.filter((s) => saiCaixa(s.origem ?? "caixa")), (s) => s.valor)
    - sum(d.pagamentos.filter((p) => saiCaixa(p.origem)), (p) => p.valor)
    - sum(contasPagasNaoVinc.filter((c) => saiCaixa(c.origem)), (c) => c.valor);
  const banco = r.cartao + r.pix
    - sum(d.saidas.filter((s) => s.origem === "banco"), (s) => s.valor)
    - sum(d.pagamentos.filter((p) => p.origem === "banco"), (p) => p.valor)
    - sum(contasPagasNaoVinc.filter((c) => c.origem === "banco"), (c) => c.valor);

  return {
    ...r, faturamentoBruto, totalFuncionarios, totalContasPagas, totalContasPagasBruto,
    totalContasPendentes, realizado, projetado: realizado - totalContasPendentes, caixaFisico, banco,
    contasJaNasSaidas: totalContasPagasBruto - totalContasPagas,
  };
}

/** Linhas da tabela mensal (uma por dia). TOTAL = Recebimentos − Saídas diárias. */
export function linhasMensais(ano: number, mes: number, d: DadosPeriodo, funcionarioIds: string[]) {
  const dias = new Date(ano, mes, 0).getDate();
  const fechPorData = new Map(d.fechamentos.map((f) => [f.data, f.id]));
  return Array.from({ length: dias }, (_, i) => {
    const data = `${ano}-${String(mes).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
    const fid = fechPorData.get(data);
    const r = resumoDiario(
      fid ? d.entradas.filter((e) => e.fechamento_id === fid) : [],
      fid ? d.saidas.filter((s) => s.fechamento_id === fid) : []);
    const pag: Record<string, number> = {};
    for (const id of funcionarioIds)
      pag[id] = sum(d.pagamentos.filter((p) => p.data === data && p.funcionario_id === id), (p) => p.valor);
    return { data, temFechamento: !!fid, dinheiro: r.dinheiro, cartao: r.cartao, pix: r.pix, pag, saidas: r.totalSaidas, total: r.resultado };
  });
}
