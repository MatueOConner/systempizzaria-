// =====================================================================
// MIGRAÇÕES DO BANCO — seguras e somente para frente
//
// Roda automaticamente sempre que o site é publicado (antes de o servidor novo aceitar acessos).
//  - Nunca apaga nem recria o banco: só aplica arquivos novos de db/migrations, em ordem.
//  - Cada migração roda numa transação: se der erro, nada é alterado e a publicação é cancelada
//    (o Render mantém a versão anterior no ar).
//  - Um "advisory lock" impede duas publicações de migrarem ao mesmo tempo.
//  - Guarda o checksum de cada migração aplicada e recusa continuar se alguém editar um arquivo
//    já aplicado (alterações devem ir num arquivo novo).
//  - Bancos criados antes deste sistema (schema rodado à mão no Neon) são reconhecidos e
//    registrados sem reexecutar nada.
//
// Uso: DATABASE_URL=... node scripts/migrar.mjs [--status]
// =====================================================================
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const TRAVA = 7_331_001; // id fixo do advisory lock
const log = (...a) => console.log("[migrar]", ...a);

if (!process.env.DATABASE_URL) { console.error("[migrar] DATABASE_URL não definida."); process.exit(1); }

const arquivos = readdirSync(DIR).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
const migracoes = arquivos.map((f) => {
  const sql = readFileSync(join(DIR, f), "utf8");
  return { versao: f.slice(0, 4), nome: f, sql, checksum: createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex") };
});
for (let i = 0; i < migracoes.length; i++)
  if (+migracoes[i].versao !== i + 1) { console.error(`[migrar] Numeração fora de ordem: ${migracoes[i].nome} (esperado ${String(i + 1).padStart(4, "0")}).`); process.exit(1); }

const c = new pg.Client({ connectionString: process.env.DATABASE_URL, application_name: "migrar" });
await c.connect();
let codigo = 0;
try {
  await c.query("select pg_advisory_lock($1)", [TRAVA]);
  await c.query(`create table if not exists schema_migrations (
    versao text primary key, nome text not null, checksum text not null, aplicada_em timestamptz not null default now())`);

  const aplicadas = new Map((await c.query("select versao, nome, checksum from schema_migrations")).rows.map((r) => [r.versao, r]));

  // Banco que já tinha a estrutura inicial aplicada manualmente: registra a 0001 sem reexecutar
  if (aplicadas.size === 0 && migracoes[0]) {
    const existe = (await c.query("select to_regclass('public.empresas') is not null as e")).rows[0].e;
    if (existe) {
      await c.query("insert into schema_migrations (versao, nome, checksum) values ($1, $2, $3)", [migracoes[0].versao, migracoes[0].nome, migracoes[0].checksum]);
      aplicadas.set(migracoes[0].versao, migracoes[0]);
      log(`Estrutura existente reconhecida; ${migracoes[0].nome} registrada sem alterar dados.`);
    }
  }

  for (const [v, r] of aplicadas) {
    const m = migracoes.find((x) => x.versao === v);
    if (!m) throw new Error(`A migração ${r.nome} está no banco mas o arquivo sumiu do código. Restaure o arquivo.`);
    if (m.checksum !== r.checksum) throw new Error(`O arquivo ${m.nome} foi alterado depois de aplicado. Desfaça a edição e crie uma migração nova.`);
  }

  const pendentes = migracoes.filter((m) => !aplicadas.has(m.versao));
  if (process.argv.includes("--status")) {
    log(`${aplicadas.size} aplicada(s), ${pendentes.length} pendente(s)${pendentes.length ? ": " + pendentes.map((p) => p.nome).join(", ") : ""}`);
  } else if (!pendentes.length) {
    log(`Banco atualizado (${aplicadas.size} migração(ões)). Nada a fazer.`);
  } else {
    for (const m of pendentes) {
      log(`Aplicando ${m.nome}…`);
      await c.query("begin");
      try {
        await c.query("set local lock_timeout = '10s'");      // não trava o site esperando lock
        await c.query("set local statement_timeout = '5min'");
        await c.query(m.sql);
        await c.query("insert into schema_migrations (versao, nome, checksum) values ($1, $2, $3)", [m.versao, m.nome, m.checksum]);
        await c.query("commit");
        log(`  ✓ ${m.nome}`);
      } catch (e) {
        await c.query("rollback");
        throw new Error(`Falha em ${m.nome}: ${e.message}. Nenhuma alteração desta migração foi gravada.`);
      }
    }
  }
} catch (e) {
  console.error("[migrar] ERRO:", e.message);
  codigo = 1;
} finally {
  await c.query("select pg_advisory_unlock($1)", [TRAVA]).catch(() => {});
  await c.end();
}
process.exit(codigo);
