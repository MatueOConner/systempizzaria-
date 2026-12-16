-- =====================================================================
-- MIGRAÇÃO 0005 — contas fixas do mês
-- Lista de contas que se repetem todo mês (Energia, Internet…). Na tela Contas a pagar elas
-- aparecem sempre; o dono preenche valor e data quando paga, e isso grava um registro em
-- contas_pagar ligado à conta fixa e ao mês (competencia = 1º dia do mês).
-- Somente adições; contas já lançadas não mudam.
-- =====================================================================
create table if not exists contas_fixas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nome text not null,
  categoria_id uuid,
  ordem integer not null default 0,
  ativo boolean not null default true,         -- "remover" da lista só desativa (o histórico fica)
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, categoria_id) references categorias(empresa_id, id)
);
create index if not exists contas_fixas_empresa on contas_fixas (empresa_id, ordem);
create trigger aud_contas_fixas after insert or update or delete on contas_fixas for each row execute function fn_auditoria();

alter table contas_pagar add column if not exists conta_fixa_id uuid;
alter table contas_pagar add column if not exists competencia date;
alter table contas_pagar add constraint contas_pagar_conta_fixa_fk
  foreign key (empresa_id, conta_fixa_id) references contas_fixas(empresa_id, id);
-- uma conta fixa é paga uma vez por mês
create unique index if not exists contas_pagar_fixa_mes on contas_pagar (conta_fixa_id, competencia) where conta_fixa_id is not null;

-- lista inicial para as empresas que já existem (pode ser alterada na tela)
insert into contas_fixas (empresa_id, nome, categoria_id, ordem)
select e.id, n.nome, (select c.id from categorias c where c.empresa_id = e.id and c.tipo = 'conta' and c.nome = n.cat limit 1), n.ordem
from empresas e
cross join (values ('Energia','Energia',1), ('Internet','Internet',2), ('Água','Água',3), ('Gás','Gás',4),
                   ('Marketing','Marketing',5), ('Tráfego pago','Tráfego pago',6)) as n(nome, cat, ordem)
where not exists (select 1 from contas_fixas f where f.empresa_id = e.id);

-- empresas novas já nascem com a mesma lista
create or replace function fn_nova_empresa() returns trigger
language plpgsql as $$
begin
  insert into empresa_usuarios (empresa_id, user_id, papel) values (new.id, new.owner_id, 'admin');
  insert into categorias (empresa_id, nome, tipo)
  select new.id, n, 'saida' from unnest(array['Boy / motoboy','Diárias','Compras','Taxas','Outras despesas']) n;
  insert into categorias (empresa_id, nome, tipo)
  select new.id, n, 'conta' from unnest(array['Marketing','Tráfego pago','Energia','Água','Internet','Gás','Aluguel','Fornecedores','Outros pagamentos']) n;
  insert into contas_fixas (empresa_id, nome, categoria_id, ordem)
  select new.id, n.nome, (select c.id from categorias c where c.empresa_id = new.id and c.tipo = 'conta' and c.nome = n.cat limit 1), n.ordem
  from (values ('Energia','Energia',1), ('Internet','Internet',2), ('Água','Água',3), ('Gás','Gás',4),
               ('Marketing','Marketing',5), ('Tráfego pago','Tráfego pago',6)) as n(nome, cat, ordem);
  return new;
end $$;
