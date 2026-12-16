-- =====================================================================
-- MIGRAÇÃO 0002 — importação de planilhas antigas
--  1. Entradas aceitam o tipo 'cartao' (cartão sem separação débito/crédito, só de dados antigos).
--     A regra é AMPLIADA: todo dado existente continua válido. A versão anterior do site
--     segue funcionando (ela só não grava esse tipo novo).
--  2. Tabela "importacoes" + coluna importacao_id: cada registro importado sabe de qual
--     importação veio, o que permite conferir e desfazer uma importação inteira.
-- Somente adições; nenhum dado é apagado ou alterado.
-- =====================================================================

-- 1. tipo "cartao" (não separado)
alter table entradas drop constraint if exists entradas_tipo_check; -- destrutivo-aprovado: troca a regra por outra mais ampla (aceita 'cartao'); nenhum dado é afetado
alter table entradas add constraint entradas_tipo_check check (tipo in ('dinheiro','debito','credito','cartao','pix'));

-- 2. controle de importações
create table if not exists importacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  arquivo text not null,
  hash text not null,                      -- impede importar o mesmo arquivo duas vezes
  resumo jsonb not null default '{}'::jsonb,
  user_id uuid default usuario_atual() references usuarios(id),
  criada_em timestamptz not null default now(),
  desfeita_em timestamptz,
  unique (empresa_id, id)
);
create unique index if not exists importacoes_hash_ativa on importacoes (empresa_id, hash) where desfeita_em is null;

alter table fechamentos_diarios     add column if not exists importacao_id uuid references importacoes(id);
alter table entradas                add column if not exists importacao_id uuid references importacoes(id);
alter table saidas                  add column if not exists importacao_id uuid references importacoes(id);
alter table pagamentos_funcionarios add column if not exists importacao_id uuid references importacoes(id);
alter table contas_pagar            add column if not exists importacao_id uuid references importacoes(id);

create index if not exists entradas_importacao on entradas (importacao_id) where importacao_id is not null;
create index if not exists saidas_importacao on saidas (importacao_id) where importacao_id is not null;
create index if not exists pagamentos_importacao on pagamentos_funcionarios (importacao_id) where importacao_id is not null;
create index if not exists contas_importacao on contas_pagar (importacao_id) where importacao_id is not null;
create index if not exists fechamentos_importacao on fechamentos_diarios (importacao_id) where importacao_id is not null;

create trigger aud_importacoes after insert or update or delete on importacoes for each row execute function fn_auditoria();
