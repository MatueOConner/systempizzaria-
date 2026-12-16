import * as XLSX from "xlsx";

/** Gera e baixa um arquivo .xlsx com as linhas informadas. */
export function exportarExcel(nome: string, rows: Record<string, any>[], aba = "Relatório") {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, aba.slice(0, 31));
  XLSX.writeFile(wb, `${nome}.xlsx`);
}
