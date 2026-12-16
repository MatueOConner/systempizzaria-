-- =====================================================================
-- MIGRAÇÃO 0001 — estrutura inicial do banco
-- Aplicada automaticamente por scripts/migrar.mjs. NUNCA edite uma migração já publicada:
-- crie um novo arquivo 0002_..., 0003_... com a alteração.
-- Toda tabela financeira tem empresa_id; o servidor só libera dados das empresas do usuário
-- e chaves compostas impedem ligar registros de empresas diferentes.
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- USUÁRIOS ----------
create table usuarios (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  nome text,
  senha_hash text not null,               -- bcrypt; a senha nunca é guardada
  created_at timestamptz not null default now()
);

-- usuário da requisição atual (definido pelo servidor em cada transação)
create or replace function usuario_atual() returns uuid language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid;
$$;

-- ---------- EMPRESAS E ACESSO ----------
create table empresas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default usuario_atual() references usuarios(id),
  razao_social text not null,
  nome_fantasia text,
  cnpj text,
  endereco text,
  telefone text,
  logo_url text,                         -- imagem guardada no próprio banco (data URL)
  created_at timestamptz not null default now()
);

create table empresa_usuarios (
  empresa_id uuid not null references empresas(id) on delete cascade,
  user_id uuid not null references usuarios(id) on delete cascade,
  papel text not null default 'admin' check (papel in ('admin','operador','leitura')),
  primary key (empresa_id, user_id)
);

-- ---------- CADASTROS ----------
create table categorias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nome text not null,
  tipo text not null check (tipo in ('saida','conta')),
  unique (empresa_id, id),
  unique (empresa_id, tipo, nome)
);

create table contas_bancarias (            -- preparado para conciliação/saldos futuros
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nome text not null,
  banco text,
  saldo_inicial numeric(14,2) not null default 0,
  ativo boolean not null default true,
  unique (empresa_id, id)
);

create table funcionarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nome text not null,
  cargo text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, id)
);

-- ---------- FECHAMENTO DIÁRIO ----------
create table fechamentos_diarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  data date not null,
  observacao text,
  created_at timestamptz not null default now(),
  unique (empresa_id, data),
  unique (empresa_id, id)
);

create table entradas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  fechamento_id uuid not null,
  tipo text not null check (tipo in ('dinheiro','debito','credito','pix')),
  valor numeric(14,2) not null check (valor > 0),
  referencia text,                       -- nº da comanda, etc.
  created_at timestamptz not null default now(),
  foreign key (empresa_id, fechamento_id) references fechamentos_diarios(empresa_id, id) on delete cascade
);

-- ---------- CONTAS A PAGAR ----------
create table contas_pagar (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nome text not null,
  categoria_id uuid,
  descricao text,
  valor numeric(14,2) not null check (valor > 0),
  vencimento date not null,
  data_pagamento date,
  status text not null default 'pendente' check (status in ('pendente','pago')),
  forma_pagamento text,
  origem text check (origem in ('caixa','banco')),
  conta_bancaria_id uuid,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, categoria_id) references categorias(empresa_id, id),
  foreign key (empresa_id, conta_bancaria_id) references contas_bancarias(empresa_id, id)
);

create table saidas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  fechamento_id uuid not null,
  descricao text not null,
  categoria_id uuid,
  valor numeric(14,2) not null check (valor > 0),
  forma_pagamento text,
  origem text check (origem in ('caixa','banco')),
  conta_bancaria_id uuid,
  conta_pagar_id uuid unique,            -- vínculo que impede descontar duas vezes
  created_at timestamptz not null default now(),
  foreign key (empresa_id, fechamento_id) references fechamentos_diarios(empresa_id, id) on delete cascade,
  foreign key (empresa_id, categoria_id) references categorias(empresa_id, id),
  foreign key (empresa_id, conta_bancaria_id) references contas_bancarias(empresa_id, id),
  foreign key (empresa_id, conta_pagar_id) references contas_pagar(empresa_id, id) on delete cascade
);

create table pagamentos_funcionarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  funcionario_id uuid not null,
  data date not null,
  valor numeric(14,2) not null check (valor > 0),
  descricao text,
  forma_pagamento text,
  origem text not null check (origem in ('caixa','banco')),
  conta_bancaria_id uuid,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, funcionario_id) references funcionarios(empresa_id, id),
  foreign key (empresa_id, conta_bancaria_id) references contas_bancarias(empresa_id, id)
);

create index on entradas (empresa_id, fechamento_id);
create index on saidas (empresa_id, fechamento_id);
create index on pagamentos_funcionarios (empresa_id, data);
create index on contas_pagar (empresa_id, vencimento);
create index on contas_pagar (empresa_id, data_pagamento);
create index on fechamentos_diarios (empresa_id, data);

-- ---------- HISTÓRICO DE ALTERAÇÕES ----------
create table auditoria (
  id bigserial primary key,
  empresa_id uuid,
  tabela text not null,
  registro_id uuid,
  acao text not null,
  antes jsonb,
  depois jsonb,
  user_id uuid default usuario_atual(),
  em timestamptz not null default now()
);
create index on auditoria (empresa_id, em desc);

create or replace function fn_auditoria() returns trigger
language plpgsql as $$
declare r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into auditoria (empresa_id, tabela, registro_id, acao, antes, depois)
  values (
    case when tg_table_name = 'empresas' then (r->>'id')::uuid else (r->>'empresa_id')::uuid end,
    tg_table_name, (r->>'id')::uuid, tg_op,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['empresas','categorias','contas_bancarias','funcionarios','fechamentos_diarios',
    'entradas','saidas','pagamentos_funcionarios','contas_pagar'] loop
    execute format('create trigger aud_%1$s after insert or update or delete on %1$s for each row execute function fn_auditoria()', t);
  end loop; end $$;

-- ---------- REGRAS AUTOMÁTICAS ----------
-- Nova empresa: criador vira admin + categorias padrão
create or replace function fn_nova_empresa() returns trigger
language plpgsql as $$
begin
  insert into empresa_usuarios (empresa_id, user_id, papel) values (new.id, new.owner_id, 'admin');
  insert into categorias (empresa_id, nome, tipo)
  select new.id, n, 'saida' from unnest(array['Boy / motoboy','Diárias','Compras','Taxas','Outras despesas']) n;
  insert into categorias (empresa_id, nome, tipo)
  select new.id, n, 'conta' from unnest(array['Marketing','Tráfego pago','Energia','Água','Internet','Gás','Aluguel','Fornecedores','Outros pagamentos']) n;
  return new;
end $$;
create trigger trg_nova_empresa after insert on empresas for each row execute function fn_nova_empresa();

-- Status pago/pendente mantém data_pagamento coerente
create or replace function fn_conta_status() returns trigger language plpgsql as $$
begin
  if new.status = 'pago' and new.data_pagamento is null then new.data_pagamento := current_date; end if;
  if new.status = 'pendente' then new.data_pagamento := null; end if;
  return new;
end $$;
create trigger trg_conta_status before insert or update on contas_pagar for each row execute function fn_conta_status();

-- Pagar conta (transação única). p_lancar_saida = também lançar nas SAÍDAS do dia.
create or replace function marcar_conta_paga(p_conta uuid, p_data date, p_lancar_saida boolean)
returns void language plpgsql as $$
declare c contas_pagar; f uuid;
begin
  update contas_pagar set status = 'pago', data_pagamento = coalesce(p_data, current_date)
   where id = p_conta returning * into c;
  if not found then raise exception 'Conta não encontrada'; end if;
  delete from saidas where conta_pagar_id = c.id;
  if p_lancar_saida then
    insert into fechamentos_diarios (empresa_id, data) values (c.empresa_id, c.data_pagamento)
      on conflict (empresa_id, data) do nothing;
    select id into f from fechamentos_diarios where empresa_id = c.empresa_id and data = c.data_pagamento;
    insert into saidas (empresa_id, fechamento_id, descricao, categoria_id, valor, forma_pagamento, origem, conta_bancaria_id, conta_pagar_id)
    values (c.empresa_id, f, c.nome, c.categoria_id, c.valor, c.forma_pagamento, c.origem, c.conta_bancaria_id, c.id);
  end if;
end $$;

create or replace function desmarcar_conta_paga(p_conta uuid) returns void
language plpgsql as $$
begin
  delete from saidas where conta_pagar_id = p_conta;
  update contas_pagar set status = 'pendente' where id = p_conta;
end $$;

