// Teste de ponta a ponta: exige o site rodando (BASE_URL) e acesso ao mesmo banco (DATABASE_URL).
import pg from "pg";
import bcrypt from "bcryptjs";
const B = process.env.BASE_URL || "http://localhost:3100"; let ck = "";
const call = async (p, body, method = "POST", cookie = ck) => {
  const r = await fetch(B + p, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const sc = r.headers.get("set-cookie"); if (sc && cookie === ck) ck = sc.split(";")[0];
  let j = null; try { j = await r.json(); } catch {} return { s: r.status, j };
};
const dbq = (b, c) => call("/api/db", b, "POST", c);
const ok = (cond, msg) => { console.log((cond ? "OK   " : "FALHA") + " " + msg); if (!cond) process.exitCode = 1; };

ok((await call("/api/auth/primeiro-acesso", { codigo: "errado", email: "a@a.com", senha: "12345678" })).s === 403, "primeiro acesso recusa código errado");
ok((await call("/api/auth/primeiro-acesso", { codigo: process.env.CODIGO_PRIMEIRO_ACESSO, email: "dono@empresa.com", senha: "senhaForte1", nome: "Dono" })).j?.ok, "primeiro acesso cria usuário");
ok((await call("/api/auth/primeiro-acesso", { codigo: process.env.CODIGO_PRIMEIRO_ACESSO, email: "x@x.com", senha: "senhaForte1" })).s === 403, "segundo 'primeiro acesso' bloqueado");
ok((await call("/api/auth/login", { email: "dono@empresa.com", senha: "errada" }, "POST", "")).s === 401, "login com senha errada recusado");
ck = ""; ok((await call("/api/auth/login", { email: "DONO@empresa.com", senha: "senhaForte1" })).j?.ok, "login correto");

const A = (await dbq({ table: "empresas", op: "insert", values: { razao_social: "Empresa A Ltda", nome_fantasia: "A" } })).j.data[0];
const Bz = (await dbq({ table: "empresas", op: "insert", values: { razao_social: "Empresa B Ltda", nome_fantasia: "B" } })).j.data[0];
ok(A?.id && Bz?.id, "duas empresas criadas");
const cats = (await dbq({ table: "categorias", filters: [["empresa_id", "eq", A.id]] })).j.data;
ok(cats.length === 14, "categorias padrão criadas (" + cats.length + ")");

// fechamento diário da empresa A
const f = (await dbq({ table: "fechamentos_diarios", op: "upsert", values: { empresa_id: A.id, data: "2026-12-01" }, onConflict: "empresa_id,data", ignoreDuplicates: true })).j.data[0];
const ent = [["dinheiro","0.10"],["dinheiro","0.20"],["debito","100.00"],["credito","50.55"],["pix","1234.56"]];
for (const [tipo, valor] of ent) await dbq({ table: "entradas", op: "insert", values: { empresa_id: A.id, fechamento_id: f.id, tipo, valor } });
const lidas = (await dbq({ table: "entradas", columns: "tipo,valor", filters: [["empresa_id","eq",A.id],["fechamento_id","in",[f.id]]] })).j.data;
ok(lidas.length === 5 && lidas[0].valor === "0.10", "entradas gravadas com valor decimal exato (" + lidas.map(l=>l.valor).join(",") + ")");
const fd = (await dbq({ table: "fechamentos_diarios", columns: "data", filters: [["empresa_id","eq",A.id]] })).j.data[0];
ok(fd.data === "2026-12-01", "data volta como texto AAAA-MM-DD, sem fuso (" + fd.data + ")");
ok((await dbq({ table: "entradas", op: "insert", values: { empresa_id: A.id, fechamento_id: f.id, tipo: "pix", valor: "-5" } })).s === 400, "valor negativo recusado pelo banco");

// ISOLAMENTO
ok((await dbq({ table: "entradas" })).s === 403, "consulta sem empresa recusada");
ok((await dbq({ table: "entradas", op: "insert", values: { empresa_id: Bz.id, fechamento_id: f.id, tipo: "pix", valor: "10" } })).s === 400, "lançamento da empresa B em fechamento da A bloqueado pela chave composta");
ok((await dbq({ table: "usuarios", filters: [] })).s === 403, "tabela de usuários inacessível");
ok((await dbq({ table: "entradas; drop table usuarios", filters: [] })).s === 403, "nome de tabela malicioso recusado");
ok((await dbq({ table: "entradas", columns: "valor, (select senha_hash from usuarios)", filters: [["empresa_id","eq",A.id]] })).s === 403, "coluna maliciosa recusada");
ok((await dbq({ table: "entradas", op: "update", values: { empresa_id: Bz.id }, filters: [["empresa_id","eq",A.id],["fechamento_id","eq",f.id]] })).s === 403, "não permite mover registro para outra empresa");

// segundo usuário não vê nada da empresa A
await call("/api/auth/logout"); 
await (async () => { const bc = bcrypt;
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect(); await c.query("insert into usuarios (email, senha_hash) values ('intruso@x.com', $1)", [await bc.hash("intruso123", 4)]); await c.end(); })();
let ck2 = ""; { const r = await fetch(B + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "intruso@x.com", senha: "intruso123" }) }); ck2 = r.headers.get("set-cookie").split(";")[0]; }
ok((await dbq({ table: "empresas" }, ck2)).j.data.length === 0, "outro usuário não lista as empresas");
ok((await dbq({ table: "entradas", filters: [["empresa_id","eq",A.id]] }, ck2)).s === 403, "outro usuário não lê dados da empresa A");
ok((await dbq({ table: "empresas", op: "update", values: { razao_social: "hack" }, filters: [["id","eq",A.id]] }, ck2)).s === 403, "outro usuário não altera a empresa A");
ok((await call("/api/rpc", { name: "desmarcar_conta_paga", args: { p_conta: A.id } }, "POST", ck2)).s === 403, "outro usuário não usa funções na empresa A");

// contas a pagar: pagar pelo caixa com lançamento nas saídas (transação)
ck = ""; await call("/api/auth/login", { email: "dono@empresa.com", senha: "senhaForte1" });
const conta = (await dbq({ table: "contas_pagar", op: "insert", values: { empresa_id: A.id, nome: "Energia", valor: "300.00", vencimento: "2026-12-10", origem: "caixa" } })).j.data[0];
ok((await call("/api/rpc", { name: "marcar_conta_paga", args: { p_conta: conta.id, p_data: "2026-12-01", p_lancar_saida: true } })).j?.error === null, "conta paga pelo caixa e lançada nas saídas do dia");
const c2 = (await dbq({ table: "contas_pagar", filters: [["empresa_id","eq",A.id],["id","eq",conta.id]] })).j.data[0];
const sv = (await dbq({ table: "saidas", filters: [["empresa_id","eq",A.id],["conta_pagar_id","eq",conta.id]] })).j.data;
ok(c2.status === "pago" && c2.data_pagamento === "2026-12-01" && sv.length === 1, "status, data de pagamento e saída vinculada corretos");
await call("/api/rpc", { name: "desmarcar_conta_paga", args: { p_conta: conta.id } });
const sv2 = (await dbq({ table: "saidas", filters: [["empresa_id","eq",A.id],["conta_pagar_id","eq",conta.id]] })).j.data;
const c3 = (await dbq({ table: "contas_pagar", filters: [["empresa_id","eq",A.id],["id","eq",conta.id]] })).j.data[0];
ok(sv2.length === 0 && c3.status === "pendente" && c3.data_pagamento === null, "desfazer pagamento remove a saída e limpa a data");
ok((await dbq({ table: "categorias", op: "delete", filters: [["empresa_id","eq",A.id]] })).s === 403, "exclusão em massa recusada");

const aud = (await dbq({ table: "auditoria", filters: [["empresa_id","eq",A.id]], order: [["em", false]], limit: 3 })).j.data;
ok(aud.length && aud[0].user_id, "histórico de alterações registra o usuário");
ok((await dbq({ table: "auditoria", op: "delete", filters: [["empresa_id","eq",A.id],["id","eq",1]] })).s === 403, "histórico não pode ser apagado");

const saude = await call("/api/saude", null, "GET", "");
ok(saude.s === 200 && saude.j.migracoes >= 1, "health check responde com o banco migrado");
