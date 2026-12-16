-- =====================================================================
-- MIGRAÇÃO 0003 — taxas da maquininha de cartão
-- Lançamentos feitos pela Calculadora de cartão guardam:
--   valor        = valor LÍQUIDO (já sem a taxa) — é o que soma no CARTÃO e no faturamento
--   valor_bruto  = valor da venda
--   taxa_bp      = taxa em centésimos de % (200 = 2%, 140 = 1,4%)
--   modalidade   = debito | credito | infinite_deb | infinite_cre
-- Taxas de cada empresa ficam em empresas.taxas_cartao (vazio = taxas padrão do sistema).
-- Somente adições; lançamentos existentes não mudam.
-- =====================================================================
alter table entradas add column if not exists modalidade text;
alter table entradas add column if not exists valor_bruto numeric(14,2);
alter table entradas add column if not exists taxa_bp integer;
alter table entradas add constraint entradas_modalidade_check
  check (modalidade is null or modalidade in ('debito','credito','infinite_deb','infinite_cre'));
alter table entradas add constraint entradas_bruto_check
  check (valor_bruto is null or (valor_bruto >= valor and taxa_bp between 0 and 10000));

alter table empresas add column if not exists taxas_cartao jsonb;
