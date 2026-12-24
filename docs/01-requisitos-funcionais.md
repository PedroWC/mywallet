# 01 — Requisitos funcionais

Prioridade: **M** deve, **S** deveria, **C** poderia, **W** fora do MVP. Fase refere-se ao [plano de entrega](11-plano-de-entrega.md).

## Autenticação (AUT)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-AUT-01 | Login por e-mail e senha. | M | 1 |
| RF-AUT-02 | Logout com revogação da sessão. | M | 1 |
| RF-AUT-03 | Renovação de sessão por refresh token rotativo. | M | 1 |
| RF-AUT-04 | Atraso progressivo por (e-mail, IP) após 3 falhas seguidas de senha no login (RN-USR-14); bloqueio de 15 min após 5 falhas na troca de senha (RN-USR-10). | M | 1 |
| RF-AUT-05 | Recuperação de senha por link de uso único. | S | 1 |
| RF-AUT-06 | Troca de senha com sessão ativa. | M | 1 |
| RF-AUT-07 | Segundo fator TOTP opcional. | C | 5 |
| RF-AUT-08 | Listar e encerrar sessões ativas. | C | 5 |
| RF-AUT-09 | Token de API de poder mínimo para um agente externo criar lançamentos (criar, listar e revogar em Ajustes). | C | 5 |

## Administração de usuários (USR)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-USR-01 | Criar convite com e-mail, papel e validade. | M | 1 |
| RF-USR-02 | Aceitar convite: o convidado define nome e senha por link de uso único. | M | 1 |
| RF-USR-03 | Listar convites com status (pendente, aceito, expirado, revogado) e revogar. | M | 1 |
| RF-USR-04 | Listar usuários, bloquear e desbloquear. | M | 1 |
| RF-USR-05 | Gerar link de redefinição de acesso para um usuário. | S | 1 |
| RF-USR-06 | O administrador não vê dados financeiros de outros usuários. | M | 1 |
| RF-USR-07 | Excluir usuário e todos os dados dele, com confirmação. | S | 5 |
| RF-USR-08 | Trilha de auditoria das ações administrativas. | S | 1 |
| RF-USR-09 | Impedir bloqueio ou exclusão do último administrador. | M | 1 |
| RF-USR-10 | Papéis administrativos `SUPORTE` e `FINANCEIRO`, com permissões próprias (RN-PAP). | S | T2-O8 |
| RF-USR-11 | Métricas do negócio por mês, só com números do serviço (RN-MET). | S | T2-O8 |

## Cadastros (CAD)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-CAD-01 | CRUD de meios de pagamento (nome, tipo, fechamento, vencimento, emissor). | M | 2 |
| RF-CAD-02 | CRUD de responsáveis. O titular existe por padrão e não se exclui. | M | 2 |
| RF-CAD-03 | CRUD de categorias com grupo de orçamento opcional. | M | 2 |
| RF-CAD-04 | Inativar em vez de excluir quando há lançamentos vinculados. | M | 2 |
| RF-CAD-05 | Onboarding cria titular, "Conta própria (Pix/débito)" e categorias sugeridas. | S | 2 |

## Lançamentos (LAN)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-LAN-01 | Criar lançamento rápido (valor, estabelecimento, meio, responsável; data padrão = hoje). | M | 2 |
| RF-LAN-02 | Tipos: despesa, receita, estorno e aporte à reserva. | M | 2 |
| RF-LAN-03 | Editar e excluir lançamento. | M | 2 |
| RF-LAN-04 | Marcar despesa como paga com saldo da reserva. | S | 2 |
| RF-LAN-05 | Sugerir categoria, meio e responsável pelo histórico do estabelecimento. | S | 2 |
| RF-LAN-06 | Autocompletar estabelecimento. | S | 2 |
| RF-LAN-07 | Alertar possível duplicidade (mesma data, valor e estabelecimento). | S | 2 |
| RF-LAN-08 | Calcular a competência pela data e pelo fechamento do cartão, com ajuste manual. | M | 2 |
| RF-LAN-09 | Listar com filtros (mês, meio, responsável, categoria, tipo, texto, conferido) e total do filtro. | M | 2 |
| RF-LAN-10 | Duplicar lançamento. | C | 5 |
| RF-LAN-11 | Edição em lote de categoria e responsável. | C | 5 |
| RF-LAN-12 | Campo de observação. | M | 2 |
| RF-LAN-13 | Fila offline de lançamentos (avulso novo, com o app aberto) com envio automático. | S | 6 |
| RF-LAN-14 | Lista "Pendentes de classificação" (sem categoria). | S | 3 |
| RF-LAN-15 | Dividir despesa ou estorno entre responsáveis (RN-DIV, T2-O3 #10). | S | T2 |
| RF-LAN-16 | Etiquetas de lançamento com total por etiqueta, filtro e edição em lote (RN-ETQ, T2-O3 #8). | S | T2 |

## Recorrências (REC)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-REC-01 | CRUD de recorrências (despesa, receita, aporte). | M | 3 |
| RF-REC-02 | Gerar os lançamentos da competência a partir das recorrências ativas, de forma idempotente. | M | 3 |
| RF-REC-03 | Recorrência de valor variável (água): gera com o último valor e marca "a confirmar". | S | 3 |
| RF-REC-04 | Pausar e encerrar recorrência sem apagar histórico. | M | 3 |

## Parcelamentos (PAR)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-PAR-01 | Criar compra parcelada (valor da parcela, número de parcelas, primeira competência) e gerar todas as parcelas. | M | 3 |
| RF-PAR-02 | Exibir "n/N" em cada parcela. | M | 3 |
| RF-PAR-03 | Editar e cancelar parcelamento nas parcelas futuras. | M | 3 |
| RF-PAR-04 | Resumo de parcelas a vencer por mês. | S | 3 |

## Visão do mês (MES)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-MES-01 | Resumo do mês: receitas, fixos, variáveis e saldo. | M | 3 |
| RF-MES-02 | Gasto médio por dia e projeção de fechamento do mês. | S | 3 |
| RF-MES-03 | Totais por meio de pagamento (fatura prevista). | M | 3 |
| RF-MES-04 | Totais por responsável. | M | 3 |
| RF-MES-05 | Totais por categoria. | S | 3 |
| RF-MES-06 | Navegar entre meses. | M | 3 |
| RF-MES-07 | Comparar com o mês anterior. | C | 5 |
| RF-MES-08 | Disponível do mês e por dia no topo do resumo. | M | 6 |
| RF-MES-09 | Calendário do mês com o gasto de cada dia contra o limite diário. | S | 6 |

## Modo 50/30/20 (ORC)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-ORC-01 | Ativar e desativar o modo por usuário. | M | 3 |
| RF-ORC-02 | Percentuais configuráveis (padrão 50/30/20, soma 100). | S | 3 |
| RF-ORC-03 | Com o modo ativo, barras de consumo por grupo sobre a receita do mês. | M | 3 |
| RF-ORC-04 | Com o modo inativo, nenhuma tela exibe o 50/30/20. | M | 3 |
| RF-ORC-05 | Categoria sem grupo conta em "Não classificado". | S | 3 |

## Teto por categoria (TET)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-TET-01 | Ligar e desligar o teto por categoria por usuário; desligado, nenhuma tela o menciona. | S | T2 |
| RF-TET-02 | Definir, trocar e remover o teto mensal de uma categoria, valendo do mês atual em diante. | S | T2 |
| RF-TET-03 | Mostrar no Mês o consumo de cada teto, com quanto resta ou passou e a situação em texto. | S | T2 |

## Fatura e conferência (FAT)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-FAT-01 | Enviar o PDF da fatura escolhendo meio de pagamento e competência. | M | 4 |
| RF-FAT-02 | Detectar PDF já importado por hash. | M | 4 |
| RF-FAT-03 | Extrair itens (data, descrição, valor, parcela) por parser do emissor. | M | 4 |
| RF-FAT-04 | Fallback de extração com LLM, desligado por padrão. | C | 4 |
| RF-FAT-05 | Validar a soma dos itens contra o total da fatura e sinalizar diferença. | M | 4 |
| RF-FAT-06 | Casar itens com lançamentos conforme RN-FAT. | M | 4 |
| RF-FAT-07 | Exibir o resultado por status (conferido, provável, divergente, só na fatura, duplicado). | M | 4 |
| RF-FAT-08 | Ações por item: confirmar vínculo, vincular a outro lançamento, criar lançamento, ignorar, corrigir valor ou data do lançamento. | M | 4 |
| RF-FAT-09 | Resumo: total da fatura × total lançado × diferença. | M | 4 |
| RF-FAT-10 | Listar lançamentos do app sem item na fatura. | M | 4 |
| RF-FAT-11 | Fechar a fatura (trava os lançamentos) e reabrir. | M | 4 |
| RF-FAT-12 | Descartar o arquivo após a extração e guardar só os itens. | M | 4 |
| RF-FAT-13 | Reprocessar o casamento após alterações. | S | 4 |
| RF-FAT-14 | Tratar itens especiais: pagamento de fatura, encargos, anuidade e estorno. | S | 4 |
| RF-FAT-15 | Conferir Pix e débito por extrato OFX ou CSV. | W | — |

## A receber (ARE)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-ARE-01 | Saldo a receber por responsável não titular. | M | 4 |
| RF-ARE-02 | Extrato por responsável (lançamentos e acertos). | M | 4 |
| RF-ARE-03 | Registrar acerto (recebimento ou pagamento). | M | 4 |
| RF-ARE-04 | Gerar texto do resumo para copiar e enviar por mensagem. | C | 5 |

## Reserva (RES)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-RES-01 | Saldo da reserva = aportes − despesas pagas com a reserva. | M | 5 |
| RF-RES-02 | Meta mensal de reserva, manual ou como percentual da receita. | S | 5 |
| RF-RES-03 | Comparar real × meta por mês. | S | 5 |

## Importação da planilha (IMP)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-IMP-01 | Importar `extrato_cartao.xlsx` por upload. | S | 3 |
| RF-IMP-02 | Mapear valores da coluna Proprietário para meio de pagamento e responsável. | M | 3 |
| RF-IMP-03 | Pré-visualização com relatório de linhas ignoradas e ambíguas antes de gravar. | M | 3 |
| RF-IMP-04 | Importação idempotente por chave de linha. | S | 3 |

## Relatórios e configurações (REL, CFG)

| ID | Requisito | Pri. | Fase |
|---|---|---|---|
| RF-REL-01 | Relatório anual por mês: receita, despesa, reserva e saldo. | S | 5 |
| RF-REL-02 | Exportar o mês em CSV. | C | 5 |
| RF-CFG-01 | Preferências: tolerância de dias, fuso, modo 50/30/20, terceiros no saldo, uso de LLM. | M | 2 |
| RF-CFG-02 | Exportar todos os dados do usuário em JSON. | S | 5 |
| RF-CFG-03 | Excluir a própria conta. | S | 5 |
| RF-CFG-04 | Lembretes por e-mail, desligados por padrão, do vencimento de faturas do cartão e de contas fixas (RN-LEM). | S | T2 |
