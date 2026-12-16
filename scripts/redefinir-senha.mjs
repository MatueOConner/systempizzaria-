// Redefine a senha de um usuário diretamente no banco (para quando a senha for esquecida).
// Uso, no seu computador, dentro da pasta do projeto:
//   DATABASE_URL="postgresql://..." node scripts/redefinir-senha.mjs email@exemplo.com NovaSenha123
import pg from "pg";
import bcrypt from "bcryptjs";
const [email, senha] = process.argv.slice(2);
if (!email || !senha || senha.length < 8) { console.error("Uso: node scripts/redefinir-senha.mjs <email> <nova-senha (mín. 8)>"); process.exit(1); }
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const r = await c.query("update usuarios set senha_hash = $1 where lower(email) = lower($2)", [await bcrypt.hash(senha, 12), email]);
console.log(r.rowCount ? "Senha redefinida." : "Usuário não encontrado.");
await c.end();
