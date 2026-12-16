/**
 * Categoria de saída "Pag <nome do funcionário>" (ex.: "Pag João", "Pag. Maria", "Pagamento João")
 * não é saída: vira pagamento ao funcionário e vai para a coluna PAG. <NOME> do fechamento mensal.
 * Só vale quando existe um funcionário com esse nome (sem diferenciar acentos e maiúsculas).
 */
export const normNome = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function nomeNaCategoria(categoria: string): string | null {
  const m = /^pag(amento)?\.?\s+(de\s+|do\s+|da\s+)?(.+)$/.exec(normNome(categoria));
  return m ? m[3].trim() : null;
}

export function funcionarioDaCategoria<T extends { nome: string }>(categoria: string | null | undefined, funcionarios: T[]): T | null {
  const n = categoria ? nomeNaCategoria(categoria) : null;
  return n ? funcionarios.find((f) => normNome(f.nome) === n) ?? null : null;
}
