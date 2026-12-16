import { test } from "node:test"; import assert from "node:assert";
import { toC, fromC, parseBRL, resumoDiario, resultadoPeriodo } from "../.test-build/calc.js";
test("centavos exatos", () => { assert.equal(toC("0.1") + toC("0.2"), 30); assert.equal(fromC(toC("1234.5")), "1234.50"); assert.equal(parseBRL("1.234,56"), "1234.56"); assert.equal(parseBRL("abc"), null); });
test("diário", () => {
  const r = resumoDiario([{tipo:"dinheiro",valor:"100.10"},{tipo:"debito",valor:"50"},{tipo:"credito",valor:"25.55"},{tipo:"pix",valor:"10"}],[{valor:"30.05"}]);
  assert.equal(r.cartao, 7555); assert.equal(r.totalEntradas, 18565); assert.equal(r.resultado, 15560);
});
test("cartão não separado entra no cartão e no faturamento", () => {
  const r = resumoDiario([{tipo:"debito",valor:"10"},{tipo:"credito",valor:"20"},{tipo:"cartao",valor:"4695.64"},{tipo:"pix",valor:"1"}],[]);
  assert.equal(r.cartaoNaoSeparado, 469564); assert.equal(r.cartao, 472564); assert.equal(r.totalEntradas, 472664);
});
test("mensal sem duplicidade", () => {
  const r = resultadoPeriodo({ fechamentos:[{id:"f",data:"2026-12-01"}],
    entradas:[{fechamento_id:"f",tipo:"dinheiro",valor:"1000"},{fechamento_id:"f",tipo:"pix",valor:"500"}],
    saidas:[{fechamento_id:"f",valor:"100",origem:"caixa"},{fechamento_id:"f",valor:"200",origem:"caixa",conta_pagar_id:"c1"}],
    pagamentos:[{funcionario_id:"j",data:"2026-12-01",valor:"300",origem:"banco"}],
    contasPagas:[{id:"c1",valor:"200",origem:"caixa"},{id:"c2",valor:"150",origem:"banco"}],
    contasPendentes:[{id:"c3",valor:"80",vencimento:"2026-12-20"}] });
  assert.equal(r.faturamentoBruto, 150000);                // bruto nunca desconta
  assert.equal(r.realizado, 150000-30000-30000-15000);     // c1 não descontada 2x
  assert.equal(r.projetado, r.realizado-8000);
  assert.equal(r.caixaFisico, 100000-30000);               // dinheiro − saídas do caixa
  assert.equal(r.banco, 50000-30000-15000);
});

import { calcularTaxa, taxasDa, lerPct, pct } from "../.test-build/taxas.js";
test("taxas da maquininha (exemplos do dono)", () => {
  const t = taxasDa(null);
  assert.deepEqual(calcularTaxa(10000, t.debito), { taxa: 200, liquido: 9800 });        // 100,00 − 2%   = 98,00
  assert.deepEqual(calcularTaxa(10000, t.credito), { taxa: 400, liquido: 9600 });       // 100,00 − 4%   = 96,00
  assert.deepEqual(calcularTaxa(10000, t.infinite_deb), { taxa: 140, liquido: 9860 });  // 100,00 − 1,4% = 98,60
  assert.deepEqual(calcularTaxa(10000, t.infinite_cre), { taxa: 300, liquido: 9700 });  // 100,00 − 3%   = 97,00
  assert.deepEqual(calcularTaxa(3333, 140), { taxa: 47, liquido: 3286 });               // arredonda centavo
  assert.equal(taxasDa({ taxas_cartao: { credito: 350 } }).credito, 350);
  assert.equal(lerPct("1,4"), 140); assert.equal(lerPct("abc"), null); assert.equal(pct(140), "1,4%");
});

import { funcionarioDaCategoria, nomeNaCategoria } from "../.test-build/pagFuncionario.js";
test("categoria Pag <funcionário> vira pagamento", () => {
  const fs = [{ id: 1, nome: "João" }, { id: 2, nome: "Maria Silva" }];
  assert.equal(funcionarioDaCategoria("Pag João", fs)?.id, 1);
  assert.equal(funcionarioDaCategoria("pag joao", fs)?.id, 1);
  assert.equal(funcionarioDaCategoria("Pag. João", fs)?.id, 1);
  assert.equal(funcionarioDaCategoria("Pagamento do João", fs)?.id, 1);
  assert.equal(funcionarioDaCategoria("Pag Maria Silva", fs)?.id, 2);
  assert.equal(funcionarioDaCategoria("Pagamentos diversos", fs), null);   // não é funcionário → continua saída
  assert.equal(funcionarioDaCategoria("Compras", fs), null);
  assert.equal(funcionarioDaCategoria("Pagode", fs), null);
  assert.equal(nomeNaCategoria("Boy / motoboy"), null);
});
