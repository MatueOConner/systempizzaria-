# Regras do projeto (para quem for alterar o código, pessoa ou IA)

Sistema de gestão financeira multiempresa. Next.js 14 (App Router) + PostgreSQL (Neon), hospedado no Render.
Repositório oficial: este. Branch de produção: `main` (todo push nela é publicado depois que o CI passa).

## Fluxo obrigatório de uma alteração
1. Implementar a mudança.
2. Rodar localmente: `npm run verificar && npm run typecheck && npm test && npm run build`.
3. Se possível, rodar `npm run test:e2e` contra um PostgreSQL local (ver ci.yml).
4. Commit em português, no formato `tipo: descrição clara` (feat, fix, docs, refactor, ci, chore, db).
5. Atualizar CHANGELOG.md e `version` do package.json em mudanças visíveis ao usuário; criar tag `vX.Y.Z`.
6. `git push origin main` → GitHub Actions verifica → Render publica só se tudo passar.

## Banco de dados — regras invioláveis
- NUNCA apagar, recriar ou "resetar" o banco. Nunca rodar SQL direto em produção.
- Toda mudança de estrutura = arquivo NOVO em `db/migrations/NNNN_descricao.sql` (próximo número).
- NUNCA editar uma migração já publicada (o checksum bloqueia o deploy).
- Migrações devem ser ADITIVAS e compatíveis com a versão anterior do site, que continua no ar
  durante a publicação: adicionar tabela/coluna (com default ou nula), índice, função. Nada de DROP,
  RENAME, TRUNCATE, DELETE/UPDATE sem WHERE ou mudança de tipo. `scripts/verificar.mjs` bloqueia isso.
- Remover algo exige duas publicações: primeiro o código para de usar; depois, se o dono aprovar,
  uma migração marcada com `-- destrutivo-aprovado: motivo`.
- Valores financeiros: NUMERIC(14,2) no banco, centavos inteiros no código (lib/calc.ts).

## Segurança
- Credenciais só em variáveis de ambiente (Render → Environment). Nunca em código, commits ou logs.
- Todo acesso a dados passa por `app/api/db` (isolamento por empresa). Nova tabela por empresa:
  incluir `empresa_id`, chaves compostas e adicioná-la em `POR_EMPRESA` na rota.
- Fórmulas financeiras só mudam com pedido explícito do dono; atualizar tests/calc.test.mjs junto.
