# Gestão Financeira Multiempresa

Sistema web que substitui as planilhas de fechamento diário e mensal de duas (ou mais) empresas.

| | |
|---|---|
| **Tecnologia** | Next.js 14 (React) + PostgreSQL |
| **Hospedagem** | Render (web service Node) |
| **Banco de dados** | Neon (PostgreSQL gerenciado) |
| **Repositório oficial** | https://github.com/MatueOConner/systempizzaria- (branch `main` = produção) |

---

## Como funciona a atualização automática

```
alteração no código ──► git push na main ──► GitHub Actions (verificações)
                                                   │
                         ┌─── falhou ──────────────┤
                         ▼                         ▼ passou
               nada é publicado;           Render: build → servidor novo
               o site atual segue no ar      → aplica migrações pendentes
                                             → health check /api/saude OK
                                             → troca o tráfego para a versão nova
```

1. **Verificações no GitHub** (`.github/workflows/ci.yml`), em todo push e pull request:
   - bloqueia migrações destrutivas e segredos no código (`scripts/verificar.mjs`);
   - testa as fórmulas financeiras, compila o site e verifica os tipos;
   - aplica as migrações num banco de teste, tanto vazio quanto antigo;
   - roda um teste completo: login, separação entre empresas, contas a pagar e histórico.
2. **Publicação no Render** (`render.yaml`): `autoDeployTrigger: checksPass`, ou seja, o Render só publica se **todas** as verificações passarem.
3. **Migrações do banco** (`scripts/migrar.mjs`): rodam quando o servidor novo inicia, antes de ele receber acessos. Cada uma roda numa transação. Se der erro, nada é gravado, o servidor novo não sobe e o Render mantém a versão anterior no ar.
4. **Sem interrupção**: o Render só envia acessos ao servidor novo depois que `/api/saude` responde corretamente.

## Instalação (uma única vez)

### 1. Banco de dados no Neon
1. Em https://console.neon.tech, crie um projeto. Região: **AWS US East (N. Virginia)**, a mesma do Render (`region: virginia` no render.yaml); banco e site na mesma região deixam o sistema rápido.
2. Clique em **Connect**, marque **Connection pooling** e copie a *connection string*.
   Não é preciso rodar nenhum SQL: as tabelas são criadas automaticamente na primeira publicação.
   (Se você já rodou o `schema.sql` antigo à mão, o sistema reconhece isso e não recria nada.)

### 2. Render
1. Em https://dashboard.render.com, clique em **New → Blueprint**, conecte sua conta do GitHub e escolha o repositório `systempizzaria-`.
2. Quando pedir `DATABASE_URL`, cole a connection string do Neon.
3. `SESSION_SECRET` e `CODIGO_PRIMEIRO_ACESSO` são gerados automaticamente. Depois do primeiro deploy, copie o valor de `CODIGO_PRIMEIRO_ACESSO` em **Environment**.
4. Confira em **Settings → Build & Deploy** se *Auto-Deploy* está como **After CI Checks Pass**.
5. Acesse `https://<seu-serviço>.onrender.com`. Na tela **Primeiro acesso**, informe o código, seu e-mail e uma senha. Depois disso essa tela deixa de existir.
6. Cadastre as empresas e o funcionário João.

> **Plano gratuito do Render:** sem acesso por 15 minutos, o site hiberna e leva cerca de 1 minuto para voltar. Os dados não são afetados, porque ficam no Neon. O plano Starter elimina a hibernação.

### Rodar no seu computador (opcional)
Copie `.env.example` para `.env.local`, preencha as variáveis e rode `npm install`, `npm run migrar` e `npm run dev`.

## Manutenção

### Pedir e publicar uma melhoria
1. Descreva a melhoria (por exemplo, para o Claude, com acesso a este repositório).
2. A alteração é implementada seguindo `CLAUDE.md`, testada localmente e enviada para a `main` com uma mensagem clara (`feat: ...`, `fix: ...`).
3. O GitHub roda as verificações. Acompanhe em **Actions** no repositório: ✓ verde significa liberado, ✗ vermelho significa bloqueado.
4. Com ✓, o Render publica sozinho em poucos minutos. Acompanhe em **Events** no painel do Render.

### Alterar a estrutura do banco
Crie um arquivo **novo** em `db/migrations/` com o próximo número, por exemplo `0002_email_da_empresa.sql`:
```sql
alter table empresas add column if not exists email text;
```
- Só alterações **aditivas** (novas tabelas, colunas, índices). Os comandos `DROP`, `TRUNCATE`, `RENAME` e `DELETE`/`UPDATE` sem `WHERE` são bloqueados pelo CI.
- Nunca edite uma migração já publicada: o sistema detecta a mudança e bloqueia a publicação.
- `npm run migrar:status` mostra o que já foi aplicado.

### Ver versões e histórico
- **Commits**: todas as alterações ficam na aba *Commits* do GitHub, com descrição.
- **Versões**: as tags `v1.0.0`, `v1.1.0`… marcam cada versão; o `CHANGELOG.md` resume o que mudou.
- **Versão no ar**: `https://<seu-serviço>.onrender.com/api/saude` mostra o commit publicado.

### Desfazer uma atualização (rollback)
- **Rápido, pelo painel do Render**: em **Events**, escolha um deploy anterior e clique em **Rollback**. No plano gratuito dá para voltar aos dois deploys mais recentes. Desative o auto-deploy até corrigir, senão o próximo push publica de novo.
- **Definitivo, pelo Git**: `git revert <commit>` e `git push`. O CI verifica e o Render publica a versão corrigida, mantendo o histórico.
- **Banco**: as migrações são aditivas, então a versão anterior do código continua funcionando com o banco novo. Para desfazer *dados*, use o *instant restore* do Neon (janela de 6 h no plano gratuito, até 7 dias no Launch).

### Backup
- **Neon**: restauração para qualquer momento dentro da janela de histórico (6 h no plano gratuito).
- **Manual**: em *Configurações → Baixar backup completo*, você gera um arquivo por empresa. Recomendado uma vez por semana.

### Esqueci a senha
```
DATABASE_URL="(connection string do Neon)" npm run redefinir-senha -- seu@email.com NovaSenha123
```

## Regras financeiras

| Indicador | Fórmula |
|---|---|
| Cartão | Débito + Crédito |
| Faturamento bruto (em vermelho) | Dinheiro + Cartão + Pix. Nunca desconta nada |
| Resultado diário / TOTAL do dia na tabela mensal | Entradas − Saídas diárias |
| Resultado mensal realizado | Bruto − Saídas diárias − Pagamentos de funcionários − Contas pagas no mês |
| Resultado projetado | Realizado − Contas pendentes com vencimento no mês |
| Movimento do caixa físico | Dinheiro recebido − pagamentos com origem "caixa físico" |
| Movimento bancário | Cartão + Pix − pagamentos com origem "conta bancária" |

- **Contas pagas pelo caixa físico**: o sistema pergunta se a conta também vai para as SAÍDAS do dia. Se sim, ela fica vinculada e é descontada **uma única vez**.
- **Aviso de duplicidade**: ao lançar uma saída ou uma conta com o mesmo valor e a mesma data de outra já registrada, o sistema avisa antes de salvar.
- **Valores**: são guardados como `NUMERIC(14,2)` e somados em centavos inteiros (`npm test`).

## Segurança
- **Login**: senhas com bcrypt; sessão em cookie `httpOnly` assinado, válida por 12 h; bloqueio de 10 minutos após 5 erros de senha.
- **Acesso aos dados**: todo dado passa por `app/api/db`, que confere a sessão e prende cada consulta às empresas do usuário. As chaves compostas no banco impedem misturar empresas.
- **Credenciais**: ficam só nas variáveis de ambiente do Render. O `.gitignore` e o CI impedem o envio de `.env`, chaves e connection strings.
- **Histórico de alterações**: toda mudança fica registrada com o usuário responsável.

## Estrutura
```
app/(app)/*              telas: dashboard, fechamentos, contas, funcionários, relatórios, configurações
app/api/*                API: dados, operações em transação, login, saúde
lib/calc.ts              fórmulas financeiras (testadas)
lib/db.ts | lib/server/* cliente do navegador | conexão, sessão
db/migrations/*.sql      estrutura do banco, versionada
scripts/migrar.mjs       aplica migrações com segurança
scripts/verificar.mjs    bloqueia migrações destrutivas e segredos
tests/                   testes das fórmulas e de ponta a ponta
.github/workflows/ci.yml verificações automáticas
render.yaml              configuração de publicação no Render
CLAUDE.md                regras para futuras alterações
```
