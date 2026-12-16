# Histórico de versões

Formato: cada versão publicada recebe uma tag `vX.Y.Z` no GitHub.
Para voltar a uma versão anterior, veja "Desfazer uma atualização" no README.

## v1.8.0 — 2026-12-16
- Contas a pagar reorganizada por mês, com a lista de **contas fixas** sempre visível (Energia,
  Internet, Água, Gás, Marketing, Tráfego pago): preenche valor e data e clica em Pagar (ou Enter).
  Paga, mostra valor/data com editar e desfazer. Indicador "contas fixas em aberto".
- "Gerenciar lista": adicionar, renomear, trocar categoria, reordenar e remover contas fixas (por empresa).
- Meses antigos reconhecem as contas importadas da planilha na lista (pelo nome ou pela categoria).
- "Outras contas do mês" para contas avulsas, com o funcionamento anterior (pendente, vencimento, pagar).
- Banco: migração 0005 (somente adições + lista inicial).

## v1.7.0 — 2026-12-16
- Categoria de saída **"Pag <funcionário>"** (ex.: "Pag João") agora vira pagamento ao funcionário:
  vai para a coluna PAG. JOÃO do fechamento mensal e não soma nas saídas diárias.
  No Fechamento diário aparece num bloco amarelo próprio, com editar/excluir.
- Saídas já lançadas com essa categoria foram transferidas para a coluna do funcionário (migração 0004).

## v1.6.0 — 2026-12-16
- Saídas diárias simplificadas: só **Categoria + Valor** (sem descrição, forma de pagamento ou
  caixa/banco). A categoria fica escolhida para lançar várias seguidas; a descrição gravada é o nome
  da categoria. Saídas antigas com descrição própria mostram o texto em letra menor.

## v1.5.0 — 2026-12-16
- **Calculadora de cartão** no Fechamento diário (à direita; no celular, no topo): escolhe Débito,
  Crédito, Infinite DEB ou Infinite CRÉ, digita o valor da venda e o valor LÍQUIDO (venda − taxa
  do banco) entra no CARTÃO. Mostra o resumo do dia: vendas, taxas e líquido por modalidade.
- Taxas padrão: débito 2%, crédito 4%, Infinite DEB 1,4%, Infinite CRÉ 3%; editáveis por empresa
  em Configurações → Taxas da maquininha.
- No quadro CARTÃO cada lançamento mostra a modalidade, a venda e a taxa; editar recalcula o líquido.
- Banco: migração 0003 (somente adições).

## v1.4.0 — 2026-12-16
- Favicon próprio: um gráfico de pizza financeiro (verde e azul) cuja fatia destacada é uma pizza
  de verdade, com borda, queijo e calabresa, nas cores da planilha.
- Ícone para "Adicionar à tela inicial" no celular (iPhone e Android) e cor da barra do navegador.

## v1.3.0 — 2026-12-16
- Modo escuro em todas as telas, ligado por padrão. Botão "☾ Modo escuro / ☀ Modo claro" na barra
  lateral (no celular, no topo), na tela de login e na lista de empresas; a escolha fica salva no navegador.
- As cores da planilha ganharam versões escuras; a impressão continua sempre clara.

## v1.2.0 — 2026-12-16
- Fechamento mensal com o visual da planilha: mesmas cores (cabeçalho laranja, DATA verde, linhas
  cinza/branco, PAG. JOÃO amarelo, SAÍDAS amarelo-claro, TOTAL azul, totais em preto).
- Mostra só os dias com lançamento (opção "Mostrar dias sem lançamento" para ver todos).
- Novo bloco "Contas do mês" (como o fim da planilha) e caixas de FATURAMENTO BRUTO (vermelha)
  e RESULTADO DO MÊS (preta), com a conta explicada passo a passo.
- Fechamento diário com as mesmas cores; impressão do mensal sai colorida.

## v1.1.0 — 2026-12-16
- Nova tela **Importar planilha antiga** (Configurações → Importar planilha antiga): lê as abas mensais
  do Excel, mostra prévia mês a mês comparando com os totais da planilha e importa numa única transação.
- Dias que já têm lançamentos no sistema são pulados; o mesmo arquivo não é importado duas vezes;
  cada importação pode ser desfeita por completo.
- Novo tipo de entrada "Cartão (não separado)" para meses antigos sem divisão débito/crédito.
- Banco: migração 0002 (somente adições).

## v1.0.0 — 2026-12-15
- Primeira versão do sistema de gestão financeira multiempresa.
- Fechamento diário (dinheiro, cartão débito/crédito, pix, saídas, resultado, impressão).
- Fechamento mensal com importação automática, coluna por funcionário e faturamento bruto em destaque.
- Contas a pagar com controle de duplicidade, funcionários, relatórios (Excel/PDF), dashboard.
- Login próprio, isolamento entre empresas, histórico de alterações, backup manual.
- Migrações versionadas, verificações automáticas no GitHub e publicação automática no Render.
