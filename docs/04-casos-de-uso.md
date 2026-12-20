# 04 — Casos de uso

Atores: **Admin** (administrador), **Usuário** (inclui o administrador no uso das próprias finanças), **Sistema**.

| ID | Caso de uso | Ator principal |
|---|---|---|
| UC-01 | Autenticar | Usuário |
| UC-02 | Convidar usuário | Admin |
| UC-03 | Aceitar convite | Convidado |
| UC-04 | Gerenciar acesso de usuário | Admin |
| UC-05 | Cadastrar meio de pagamento, responsável e categoria | Usuário |
| UC-06 | Registrar lançamento | Usuário |
| UC-07 | Gerar lançamentos fixos do mês | Usuário |
| UC-08 | Cadastrar compra parcelada | Usuário |
| UC-09 | Consultar o mês | Usuário |
| UC-10 | Importar e conferir fatura | Usuário |
| UC-11 | Resolver item da fatura | Usuário |
| UC-12 | Fechar fatura | Usuário |
| UC-13 | Registrar acerto com responsável | Usuário |
| UC-14 | Importar a planilha | Usuário |
| UC-15 | Configurar o modo 50/30/20 | Usuário |

---

## UC-01 — Autenticar

- **Pré-condições:** conta ativa.
- **Fluxo principal:**
  1. O usuário informa e-mail e senha.
  2. O sistema valida as credenciais e verifica status e bloqueio.
  3. O sistema emite o access token e grava o refresh token em cookie `HttpOnly`.
  4. O sistema abre a tela inicial (Mês).
- **Fluxos alternativos:**
  - A1. Segundo fator ativo: o sistema pede o código TOTP antes do passo 3.
  - A2. Access token expirado: o cliente renova com o refresh token, sem nova tela de login.
- **Exceções:**
  - E1. Credenciais inválidas: mensagem genérica; o sistema registra a falha do par (e-mail, IP) e aplica o atraso progressivo (RN-USR-14).
  - E2. Conta bloqueada pelo administrador: mensagem "Acesso suspenso. Fale com o administrador."
  - E3. Bloqueio temporário: mensagem com o tempo restante.
- **Pós-condição:** sessão ativa; evento de login auditado.
- **Regras:** RN-USR-06, RN-USR-10, RN-USR-11.

## UC-02 — Convidar usuário

- **Ator:** Admin.
- **Pré-condições:** administrador autenticado.
- **Fluxo principal:**
  1. O administrador abre Admin → Convites e escolhe "Novo convite".
  2. Informa e-mail, papel e validade.
  3. O sistema cria o convite, gera o token e monta o link.
  4. O sistema envia o e-mail, ou exibe o link para cópia se não houver SMTP.
  5. O convite aparece como "Pendente".
- **Alternativos:** A1. Revogar convite pendente. A2. Reemitir convite expirado (novo token, anterior invalidado).
- **Exceções:** E1. E-mail já cadastrado: recusa (RN-USR-05). E2. Falha de SMTP: o convite é criado e o link é exibido.
- **Pós-condição:** convite pendente; ação auditada.
- **Regras:** RN-USR-02, RN-USR-04, RN-USR-05.

## UC-03 — Aceitar convite

- **Ator:** Convidado.
- **Pré-condições:** convite pendente e dentro da validade.
- **Fluxo principal:**
  1. O convidado abre o link.
  2. O sistema valida o token e mostra o e-mail do convite (somente leitura).
  3. O convidado informa nome e senha (com confirmação).
  4. O sistema cria a conta, marca o convite como usado e executa o onboarding (titular, "Conta própria", categorias sugeridas).
  5. O sistema autentica o novo usuário.
- **Exceções:** E1. Token inválido, usado, expirado ou revogado: tela explicativa. E2. Senha fora da política: erros por campo.
- **Pós-condição:** conta ativa com dados iniciais.
- **Regras:** RN-USR-02, RN-USR-03, RN-USR-04.

## UC-04 — Gerenciar acesso de usuário

- **Ator:** Admin.
- **Fluxo principal:**
  1. O administrador abre Admin → Usuários.
  2. Escolhe um usuário e a ação: bloquear, desbloquear, gerar link de redefinição ou excluir.
  3. O sistema pede confirmação (excluir exige digitar o e-mail).
  4. O sistema aplica a ação, revoga sessões quando for o caso e audita.
- **Exceções:** E1. Ação sobre o último administrador: recusada (RN-USR-07). E2. Tentativa de abrir dados financeiros: não existe a opção (RN-USR-08).
- **Pós-condição:** estado do usuário atualizado.

## UC-05 — Cadastrar meio de pagamento, responsável e categoria

- **Fluxo principal:**
  1. O usuário abre Mais → Cadastros e escolhe a aba.
  2. Cria ou edita o item. Para crédito, informa fechamento, vencimento e emissor do parser (C6, PicPay, Mercado Pago ou genérico).
  3. O sistema valida e grava.
- **Alternativos:** A1. Item com lançamentos: o sistema oferece "Inativar" em vez de excluir. A2. Categoria: o usuário escolhe o grupo de orçamento, campo visível só com o modo 50/30/20 ativo.
- **Exceções:** E1. Nome duplicado. E2. Crédito sem fechamento ou vencimento.
- **Regras:** RN-CAD-01 a RN-CAD-05.

## UC-06 — Registrar lançamento

- **Pré-condições:** ao menos um meio de pagamento e o titular.
- **Fluxo principal:**
  1. O usuário toca "+" na barra inferior.
  2. Informa o valor (teclado numérico) e o estabelecimento.
  3. O sistema sugere categoria, meio e responsável pelo histórico do estabelecimento.
  4. O usuário ajusta, se quiser (tipo, data, meio, responsável, categoria, observação, "pago com a reserva").
  5. O sistema calcula a competência e confirma o valor da fatura prevista.
  6. O usuário toca "Salvar". O sistema grava e volta à tela anterior, com aviso de sucesso.
- **Alternativos:**
  - A1. "Salvar e novo" mantém meio e responsável.
  - A2. Possível duplicidade: o sistema mostra o lançamento parecido e pede decisão.
  - A3. Competência manual: o usuário altera o mês e o sistema marca como manual.
- **Exceções:** E1. Valor ≤ 0 ou vazio. E2. Falha de rede: o formulário permanece preenchido e a repetição usa a mesma `Idempotency-Key`.
- **Pós-condição:** lançamento gravado e refletido na visão do mês.
- **Regras:** RN-LAN-01 a RN-LAN-11, RN-RES-02.

## UC-07 — Gerar lançamentos fixos do mês

- **Pré-condições:** recorrências cadastradas.
- **Fluxo principal:**
  1. O usuário abre o mês e vê o aviso "Fixos ainda não gerados" (ou toca "Gerar fixos").
  2. O sistema lista as recorrências aplicáveis, com valores.
  3. O usuário confirma.
  4. O sistema cria os lançamentos em transação única e ignora os já existentes.
  5. Itens de valor variável aparecem com a marca "a confirmar".
- **Exceções:** E1. Nenhuma recorrência: o sistema oferece criar a primeira.
- **Regras:** RN-REC-01 a RN-REC-04.

## UC-08 — Cadastrar compra parcelada

- **Fluxo principal:**
  1. O usuário escolhe "Parcelar" no novo lançamento.
  2. Informa estabelecimento, valor da parcela, número de parcelas, data da compra, meio e responsável.
  3. O sistema calcula a primeira competência e mostra a prévia (parcela 1/N … N/N, mês e valor).
  4. O usuário confirma. O sistema grava o parcelamento e as N parcelas em transação.
- **Alternativos:** A1. Cancelar o parcelamento depois: remove as parcelas futuras não conferidas.
- **Exceções:** E1. N fora de 2 a 120.
- **Regras:** RN-PAR-01 a RN-PAR-05.

## UC-09 — Consultar o mês

- **Fluxo principal:**
  1. O usuário abre a tela inicial.
  2. O sistema mostra o resumo da competência atual: receitas, despesas, saldo, gasto por dia, projeção, totais por meio e por responsável.
  3. O usuário navega para outro mês e abre detalhes (lista filtrada por meio, responsável ou categoria).
- **Alternativos:** A1. Modo 50/30/20 ativo: o sistema exibe as barras por grupo. A2. Fixos não gerados: aviso (UC-07).
- **Regras:** RN-MES-01 a RN-MES-06, RN-ORC-01 a RN-ORC-07.

## UC-10 — Importar e conferir fatura

- **Pré-condições:** meio de pagamento de crédito cadastrado; PDF da fatura disponível.
- **Fluxo principal:**
  1. O usuário abre Faturas → "Importar fatura".
  2. Escolhe o meio, a competência e o arquivo PDF.
  3. O sistema calcula o hash e recusa arquivo repetido.
  4. O sistema extrai os itens pelo parser do emissor.
  5. O sistema valida a soma dos itens contra o total.
  6. O sistema executa o casamento e classifica cada item.
  7. O sistema descarta o PDF e abre a tela de conferência com o resumo e as abas por status.
- **Alternativos:**
  - A1. PDF com senha: o sistema pede a senha, usada só na leitura.
  - A2. Parser não reconhece o layout: o sistema oferece o fallback com LLM (se habilitado e confirmado).
  - A3. Fatura da competência já existe e está aberta: o sistema pergunta se substitui os itens.
- **Exceções:** E1. Arquivo que não é PDF ou acima de 10 MB. E2. Nenhum item extraído. E3. Soma diferente do total: alerta, sem bloqueio.
- **Pós-condição:** fatura em `EM_CONFERENCIA` com itens classificados.
- **Regras:** RN-FAT-01 a RN-FAT-13, RN-FAT-18, RN-FAT-19.

## UC-11 — Resolver item da fatura

- **Pré-condições:** fatura em conferência.
- **Fluxo principal:**
  1. O usuário abre uma aba de status (por exemplo, "Só na fatura").
  2. Escolhe um item.
  3. O sistema mostra o item e os candidatos.
  4. O usuário aplica uma ação: confirmar vínculo, escolher outro lançamento, criar lançamento a partir do item, ignorar ou corrigir o lançamento para o valor ou a data da fatura.
  5. O sistema atualiza o status, marca o lançamento como conferido e recalcula o resumo.
- **Alternativos:** A1. Item duplicado: o usuário marca como "compra repetida válida" (cria outro lançamento) ou "cobrança duplicada" (ignora e anota). A2. Desfazer a última ação.
- **Exceções:** E1. Lançamento escolhido já vinculado a outro item: recusa.
- **Regras:** RN-FAT-09 a RN-FAT-15.

## UC-12 — Fechar fatura

- **Pré-condições:** nenhum item pendente (RN-FAT-17).
- **Fluxo principal:**
  1. O usuário toca "Fechar fatura".
  2. O sistema mostra o resumo final: total da fatura, total lançado, diferença.
  3. Se há diferença, o usuário informa a nota de fechamento.
  4. O sistema muda o status para `FECHADA` e trava os lançamentos vinculados.
- **Alternativos:** A1. Reabrir fatura fechada: o sistema muda para `EM_CONFERENCIA` e libera os lançamentos.
- **Exceções:** E1. Itens pendentes: o sistema lista o que falta.
- **Regras:** RN-FAT-16, RN-FAT-17, RN-LAN-09.

## UC-13 — Registrar acerto com responsável

- **Fluxo principal:**
  1. O usuário abre Mais → A receber e escolhe o responsável.
  2. O sistema mostra o saldo e o extrato (despesas, estornos, acertos).
  3. O usuário toca "Registrar acerto", informa valor, data e sentido (recebido ou pago).
  4. O sistema grava e recalcula o saldo.
- **Alternativos:** A1. "Copiar resumo": o sistema gera o texto com o que o responsável deve, por lançamento.
- **Exceções:** E1. Valor ≤ 0.
- **Regras:** RN-ARE-01 a RN-ARE-05.

## UC-14 — Importar a planilha

- **Fluxo principal:**
  1. O usuário abre Configurações → Importar planilha e envia o `.xlsx`.
  2. O sistema lê as abas mensais e lista os valores distintos da coluna Proprietário.
  3. O usuário mapeia cada valor para meio de pagamento e responsável (ou ignora).
  4. O sistema mostra a prévia: linhas lidas, a importar, ignoradas e pendências.
  5. O usuário confirma. O sistema grava em transação, com chave de idempotência.
  6. O sistema exibe o relatório final.
- **Exceções:** E1. Arquivo sem abas reconhecíveis. E2. Data inválida: vai ao relatório sem interromper.
- **Regras:** RN-IMP-01 a RN-IMP-09.

## UC-15 — Configurar o modo 50/30/20

- **Fluxo principal:**
  1. O usuário abre Configurações → Orçamento e liga o modo.
  2. O sistema pede os percentuais (padrão 50/30/20).
  3. O usuário atribui grupos às categorias (atalho: "Classificar em lote").
  4. O sistema passa a exibir as barras na visão do mês.
- **Alternativos:** A1. Desligar: o sistema oculta toda referência ao 50/30/20 e preserva os grupos.
- **Exceções:** E1. Percentuais que não somam 100.
- **Regras:** RN-ORC-01 a RN-ORC-07.
