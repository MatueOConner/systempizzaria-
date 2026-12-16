-- =====================================================================
-- MIGRAÇÃO 0004 — saídas com categoria "Pag <funcionário>" viram pagamento ao funcionário
-- A partir desta versão, lançar uma saída na categoria "Pag João" grava um pagamento ao João
-- (coluna PAG. JOÃO), e não uma saída. Esta migração MOVE as saídas que já tinham sido
-- lançadas assim: cria o pagamento (mesma empresa, data e valor) e só então remove a saída.
-- Pedido do dono em 16/12/2026. Não altera nada além dessas saídas.
-- =====================================================================
create temp table _mover on commit drop as
select s.id as saida_id, s.empresa_id, f.id as funcionario_id, fd.data, s.valor
from saidas s
join categorias c on c.id = s.categoria_id and c.empresa_id = s.empresa_id
join fechamentos_diarios fd on fd.id = s.fechamento_id
join funcionarios f on f.empresa_id = s.empresa_id
 and lower(translate(f.nome, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'))
   = btrim(regexp_replace(lower(translate(c.nome, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')),
                               '^pag(amento)?\.?\s+((de|do|da)\s+)?', ''))
where s.conta_pagar_id is null
  and lower(c.nome) ~ '^pag(amento)?\.?\s';

insert into pagamentos_funcionarios (empresa_id, funcionario_id, data, valor, descricao, origem)
select empresa_id, funcionario_id, data, valor, 'Lançado no fechamento diário', 'caixa' from _mover;

delete from saidas where id in (select saida_id from _mover);
