# Spec: planos e cotas (B1 e B2)

Status: **proposta, nada implementado** (2026-12-19); decisões fechadas e achados da revisão resolvidos em `docs/superpowers/specs/2026-12-20-t2-o4-fundacao-de-plataforma-design.md` (T2-O4, aberta em 2026-12-20), que prevalece onde divergir. Escrita na T2-O1; implementada na T2-O4 (migração 011). Pré-requisito da abertura para o público (T2-O5). As perguntas da seção 7 se respondem ao abrir a T2-O4, junto com a decisão 2 de `melhorias.md` ("o que cada plano limita").

## 1. Problema

Hoje todo usuário tem uso ilimitado. Para abrir o app a quem está fora do círculo do autor é preciso (B1) um catálogo de planos com limites editáveis sem deploy e (B2) um ponto único no servidor que aplica as cotas. Sem isso não há como limitar abuso nem cobrar (T2-O6).

## 2. Decisões já tomadas

| # | Decisão | Origem |
|---|---|---|
| 1 | Cota aplicada **no servidor**, por um único ponto (`GuardaDeCota`) chamado pelos casos de uso; nunca só na interface. | `melhorias.md` B2 |
| 2 | Estouro responde `422` com `code` `COTA_EXCEDIDA`; **dado do usuário nunca é apagado** por estouro ou inadimplência. | `melhorias.md`, restrições da T2 |
| 3 | Contas existentes entram num plano "Fundador" sem limite. | `melhorias.md` B1 |
| 4 | O administrador não vê dado financeiro de ninguém (D-04): a lista de usuários mostra **uso agregado** (contagens), nunca valores. | D-04, RN-USR-08 |

## 3. Modelo de dados (proposto)

```text
plano       id, codigo (único: GRATUITO, PESSOAL, FAMILIA, FUNDADOR), nome, ativo, limites jsonb
assinatura  id, usuario_id (FK, único ativo por usuário), plano_id, status (TESTE|ATIVA|SOMENTE_LEITURA|CANCELADA),
            inicio_em, fim_em, motivo, criado_em
```

- `limites` é um objeto com chaves estáveis (`lancamentosPorMes`, `faturasPorMes`, `meiosPagamento`, `responsaveis`, `veiculos`, `recorrencias`, `tokensApi`, `mesesDeHistorico`); chave ausente = sem limite. Editável pelo admin sem deploy.
- Toda conta existente ganha uma `assinatura` no plano `FUNDADOR` na própria migração (compatível com a versão anterior, que ignora as tabelas).
- Caminho de volta: `DROP TABLE assinatura, plano`.

## 4. Regras (RN- novas, a incorporar em `03`)

- **RN-PLA-01** Todo usuário tem exatamente uma assinatura vigente; sem assinatura vale o plano de menor privilégio configurado como padrão.
- **RN-PLA-02** Todo caso de uso que cria um recurso limitado passa pelo `GuardaDeCota` na mesma transação (Unit of Work), antes de gravar.
- **RN-PLA-03** Estouro de cota responde `422 COTA_EXCEDIDA` com `detalhes` (`recurso`, `limite`, `uso`) e não grava nada.
- **RN-PLA-04** Assinatura `SOMENTE_LEITURA` permite consultar e exportar, e recusa qualquer criação ou edição (`422 CONTA_SOMENTE_LEITURA`); nunca apaga dado.
- **RN-PLA-05** Mudança de plano, cota extra, extensão de teste e cortesia por admin gravam autor e motivo na auditoria (D4).
- **RN-PLA-06** Rebaixar de plano abaixo do uso atual **não apaga** nada: o usuário fica acima da cota e só não cria novos recursos até voltar ao limite.

## 5. Contrato da API (proposto)

- `GET /eu/plano` (usuário): plano, status, limites e uso do próprio usuário.
- `GET /admin/planos`, `PUT /admin/planos/:id` (admin): catálogo e edição de limites (auditado).
- `GET /admin/usuarios` passa a trazer plano, status da assinatura e **contagens** de uso; `PUT /admin/usuarios/:id/assinatura` altera plano, cota extra, extensão ou cortesia, com `motivo` obrigatório.
- Erros: `COTA_EXCEDIDA`, `CONTA_SOMENTE_LEITURA` (422), `PLANO_INEXISTENTE` (404).

## 6. Fatias verticais

| Fatia | Conteúdo | Migração |
|---|---|---|
| P1 | Migração 011 (`plano`, `assinatura`, plano Fundador para os existentes), repositório e `GET /eu/plano` | sim |
| P2 | `GuardaDeCota` e aplicação nos casos de uso de criação; varredura que exige a guarda em todo caso de uso novo | não |
| P3 | Admin: catálogo e edição de limites, lista de usuários com plano e uso (D2), auditoria (D4) | não |
| P4 | Interface do usuário: uso e limites, aviso ao chegar perto, bloqueio claro ao estourar | não |

## 7. Perguntas em aberto

- **Q-1** Existe plano gratuito permanente ou só período de teste? Recomendação: gratuito com limites baixos (acolhe quem só quer experimentar) e teste de 30 dias do plano pago.
- **Q-2** Quais recursos cada plano limita e em quanto? Recomendação: lançamentos por mês, faturas importadas por mês e meses de histórico como limites principais; cadastros (meios, responsáveis, veículos) com tetos altos só para barrar abuso.
- **Q-3** Janela de histórico (`mesesDeHistorico`): limita a **criação** ou também a **consulta**? Recomendação: só a criação e a importação; nunca esconder dado já gravado.
- **Q-4** Ao estourar, a mensagem oferece o caminho de upgrade já na T2-O4 ou só depois da cobrança (T2-O6)? Recomendação: mensagem neutra na T2-O4, com o link de upgrade entrando na T2-O6.
- **Q-5** Cota de tokens de API e o limite de taxa por minuto/dia (ADR-15) se somam ou são camadas separadas? Recomendação: camadas separadas: a cota limita quantos tokens existem, o limite de taxa limita o uso.
- **Q-6** A cortesia do admin é por tempo ou indefinida? Recomendação: por tempo, com data de fim obrigatória e motivo.

## 8. Critérios de aceitação

| ID | Dado / Quando / Então | Fatia | Teste previsto |
|---|---|---|---|
| CA-P01 | **Dado** a migração 011 sobre banco com contas existentes, **quando** aplicada, **então** toda conta tem assinatura `FUNDADOR` ativa e nenhum dado muda. | P1 | migração |
| CA-P02 | **Dado** um plano com `lancamentosPorMes = 3`, **quando** o usuário cria o 4º lançamento do mês, **então** 422 `COTA_EXCEDIDA` com recurso, limite e uso, e nada é gravado. | P2 | integração |
| CA-P03 | **Dado** o plano Fundador (sem limite), **quando** o usuário cria muitos lançamentos, **então** nenhum é recusado. | P2 | integração |
| CA-P04 | **Dado** qualquer caso de uso que cria recurso limitado, **quando** o código é varrido, **então** cada um chama o `GuardaDeCota`; um caso novo sem guarda quebra a CI. | P2 | varredura |
| CA-P05 | **Dado** uma falha depois da guarda na mesma operação, **quando** a transação reverte, **então** o uso da cota não aumenta (rollback). | P2 | integração |
| CA-P06 | **Dado** assinatura `SOMENTE_LEITURA`, **quando** o usuário tenta criar ou editar, **então** 422 `CONTA_SOMENTE_LEITURA`; consultar e exportar funcionam e nenhum dado é apagado. | P2 | integração |
| CA-P07 | **Dado** um rebaixamento abaixo do uso atual, **quando** aplicado, **então** nada é apagado e só novas criações são recusadas. | P2 | integração |
| CA-P08 | **Dado** o admin editando os limites de um plano, **quando** salva, **então** a mudança vale na próxima requisição, sem deploy, e a auditoria registra autor e motivo. | P3 | integração |
| CA-P09 | **Dado** a lista de usuários do admin, **quando** consultada, **então** traz plano, status e contagens de uso e **nenhum valor financeiro** (D-04). | P3 | integração |
| CA-P10 | **Dado** usuário comum, **quando** chama rotas `/admin/planos` ou altera assinatura, **então** 403; assinatura de outro usuário nunca aparece em `GET /eu/plano`. | P1, P3 | isolamento e papel |
| CA-P11 | **Dado** cortesia concedida com data de fim, **quando** a data passa, **então** o plano volta ao anterior e a auditoria registra a concessão. | P3 | integração |
| CA-P12 | **Dado** a tela de uso e limites, **quando** o usuário a abre, **então** vê plano, uso e limites com estados vazio, carregando e erro, em 390×844 e sem violações graves de axe. | P4 | web + e2e |

## 9. Fora do escopo

- Cobrança, gateway e Pix manual (T2-O6).
- Cadastro público, verificação de e-mail e proteção contra abuso (T2-O5).
- Faturamento fiscal (C5).

## Achados da revisão (T2-O1), a resolver ao abrir a T2-O4

- Decisão 4 e CA-P09 dão ao admin contagens de uso e plano, o que excede a RN-USR-08 e o D-04: emendar a RN-USR-08 (plano, status da assinatura e contagens; nunca valores) ou registrar D- novo antes dos CA-P08 e CA-P09.
- RN-PLA-04 ("recusa qualquer criação ou edição") precisa listar exceções em `SOMENTE_LEITURA` (trocar senha, excluir conta, revogar token, sair), com CA.
- Faltam CA para RN-PLA-01 (exatamente uma assinatura), RN-PLA-05 na troca de limites, exportação e exclusão de conta com `plano` e `assinatura`; `PUT /admin/planos/:id` precisa de `motivo` no contrato (CA-P08).
- Na RN-PLA-05, trocar "(D4)" por "item D4 do backlog" para não confundir com D-04.
