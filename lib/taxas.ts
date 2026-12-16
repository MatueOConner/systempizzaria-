/**
 * Taxas da maquininha de cartão. Taxa em centésimos de % ("bp"): 200 = 2%, 140 = 1,4%.
 * Cálculo em centavos: taxa = arredondamento(venda × bp / 10000); líquido = venda − taxa.
 * Ex.: R$ 100,00 no crédito (4%) → taxa R$ 4,00 → entra R$ 96,00.
 */
export type Modalidade = "debito" | "credito" | "infinite_deb" | "infinite_cre";
export const MODALIDADES: { id: Modalidade; nome: string; tipo: "debito" | "credito"; padrao: number }[] = [
  { id: "debito", nome: "Débito", tipo: "debito", padrao: 200 },
  { id: "credito", nome: "Crédito", tipo: "credito", padrao: 400 },
  { id: "infinite_deb", nome: "Infinite DEB", tipo: "debito", padrao: 140 },
  { id: "infinite_cre", nome: "Infinite CRÉ", tipo: "credito", padrao: 300 },
];
export const modalidade = (id?: string | null) => MODALIDADES.find((m) => m.id === id);

/** Taxas da empresa (o que estiver salvo em Configurações; senão, as padrão). */
export function taxasDa(empresa: { taxas_cartao?: Record<string, number> | null } | null | undefined): Record<Modalidade, number> {
  const t: any = {};
  for (const m of MODALIDADES) { const v = Number(empresa?.taxas_cartao?.[m.id]); t[m.id] = Number.isInteger(v) && v >= 0 && v <= 10000 ? v : m.padrao; }
  return t;
}

export function calcularTaxa(vendaCentavos: number, bp: number) {
  const taxa = Math.round((vendaCentavos * bp) / 10000);
  return { taxa, liquido: vendaCentavos - taxa };
}

/** 140 → "1,4%" */
export const pct = (bp: number) => `${(bp / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
/** "1,4" → 140 (null se inválido) */
export function lerPct(txt: string): number | null {
  const s = txt.replace("%", "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const bp = Math.round(Number(s) * 100);
  return bp <= 10000 ? bp : null;
}
