const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** centavos -> "R$ 1.234,56" */
export const brl = (c: number) => fmt.format(c / 100);
/** "2026-12-15" -> "15/12/2026" */
export const dataBR = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
export const hojeISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
export const limitesMes = (ano: number, mes: number) => {
  const ini = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = `${ano}-${String(mes).padStart(2, "0")}-${String(new Date(ano, mes, 0).getDate()).padStart(2, "0")}`;
  return { ini, fim };
};
export const ORIGENS: Record<string, string> = { caixa: "Caixa físico", banco: "Conta bancária" };
export const FORMAS = ["Dinheiro", "Pix", "Transferência", "Boleto", "Cartão de débito", "Cartão de crédito", "Débito automático"];
