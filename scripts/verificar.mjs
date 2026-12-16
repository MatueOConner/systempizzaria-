// =====================================================================
// VERIFICAÇÕES DE SEGURANÇA (rodam no GitHub antes de qualquer publicação)
//  1. Migrações: bloqueia comandos que apagam dados ou estrutura (DROP TABLE, TRUNCATE, DROP COLUMN…)
//     e bloqueia a edição/remoção de migrações já publicadas.
//  2. Segredos: bloqueia arquivos .env e senhas/connection strings reais no repositório.
//
// Uso: node scripts/verificar.mjs [ref-base]    (ref-base = commit anterior, para comparar migrações)
// Exceção consciente: escreva na MESMA linha o comentário  -- destrutivo-aprovado: <motivo>
// =====================================================================
import { execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const erros = [];
const sh = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

// ---------- 1. migrações ----------
const PERIGOSOS = [
  [/\bdrop\s+(table|schema|database|view|materialized\s+view|function|trigger|type|index|sequence)\b/i, "DROP apaga estrutura/dados"],
  [/\btruncate\b/i, "TRUNCATE apaga todos os registros"],
  [/\balter\s+table\b[^;]*\bdrop\s+(column|constraint)?\b/i, "DROP COLUMN/CONSTRAINT apaga dados ou regras"],
  [/\bdelete\s+from\b(?![^;]*\bwhere\b)/i, "DELETE sem WHERE apaga todos os registros"],
  [/\bupdate\s+\w+\s+set\b(?![^;]*\bwhere\b)/i, "UPDATE sem WHERE sobrescreve todos os registros"],
  [/\balter\s+table\b[^;]*\balter\s+column\b[^;]*\btype\b/i, "mudar tipo de coluna pode perder dados"],
  [/\brename\s+(column|to)\b/i, "renomear quebra a versão do site que ainda está no ar"],
];
for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql"))) {
  if (f.startsWith("0001_")) continue; // estrutura inicial (cria do zero; os DROP lá são só de triggers inexistentes)
  readFileSync(`db/migrations/${f}`, "utf8").split("\n").forEach((linha, i) => {
    const codigo = linha.replace(/--.*$/, "");
    if (/--\s*destrutivo-aprovado:\s*\S/.test(linha)) return;
    for (const [re, motivo] of PERIGOSOS) if (re.test(codigo)) erros.push(`db/migrations/${f}:${i + 1} — ${motivo}. Use uma alteração aditiva, ou marque "-- destrutivo-aprovado: motivo".`);
  });
}
const base = process.argv[2];
if (base && !/^0+$/.test(base)) {
  try {
    const diff = sh(`git diff --name-status ${base} HEAD -- db/migrations`);
    for (const l of diff.split("\n").filter(Boolean)) {
      const [st, arq] = l.split(/\s+/);
      if (st !== "A") erros.push(`${arq} — migrações já publicadas não podem ser alteradas ou removidas (status ${st}). Crie um arquivo novo.`);
    }
  } catch { console.log("(comparação de migrações ignorada: commit base indisponível)"); }
}

// ---------- 2. segredos ----------
const rastreados = sh("git ls-files").split("\n").filter(Boolean);
for (const f of rastreados) {
  if (/(^|\/)\.env(\..+)?$/.test(f) && !f.endsWith(".env.example")) erros.push(`${f} — arquivos .env nunca devem ir para o GitHub.`);
  if (/\.(pem|key|p12|pfx)$/.test(f)) erros.push(`${f} — chave privada no repositório.`);
}
const SEGREDOS = [
  [/postgres(ql)?:\/\/[^:\s"'`]+:(?!senha@|usuario@|SENHA|\$\{)[^@\s"'`]{6,}@(?!localhost|127\.0\.0\.1|postgres\b)/, "connection string com senha"],
  [/\bnpg_[A-Za-z0-9]{8,}/, "senha do Neon"],
  [/\brnd_[A-Za-z0-9]{20,}/, "chave de API do Render"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "token do GitHub"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "chave privada"],
];
for (const f of rastreados) {
  if (/package-lock\.json$|\.(png|jpg|ico|woff2?)$/.test(f) || f === "scripts/verificar.mjs") continue;
  let txt; try { txt = readFileSync(f, "utf8"); } catch { continue; }
  txt.split("\n").forEach((l, i) => { for (const [re, o] of SEGREDOS) if (re.test(l)) erros.push(`${f}:${i + 1} — possível ${o}. Use variáveis de ambiente.`); });
}

if (erros.length) { console.error("✗ Verificação falhou:\n  " + erros.join("\n  ")); process.exit(1); }
console.log("✓ Migrações seguras e nenhum segredo no repositório.");
