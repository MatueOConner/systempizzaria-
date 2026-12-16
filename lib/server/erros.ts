export class Recusado extends Error {}

export function mensagem(e: any): string {
  if (e instanceof Recusado) return e.message;
  switch (e?.code) {
    case "23505": return "Já existe um registro igual.";
    case "23503": return "Este registro está em uso ou faz referência a algo inexistente.";
    case "23514": return "Valor inválido (verifique se é maior que zero).";
    case "22P02": case "22007": case "22008": return "Formato de dado inválido.";
    case "42703": return "Campo inexistente.";
  }
  console.error(e);
  return "Erro ao acessar o banco de dados.";
}
