# Spec: estatísticas do veículo (abastecimento, consumo e km rodados)

Status: **F1, F2 e F3 implementadas, API e interface (2026-12-18, migração 005); F5 (agente e "completar abastecimento") implementada; F4 (série além do consumo) proposta** (2026-12-18). Origem: pedido do autor em conversa. Itens marcados *(a confirmar)* dependem de decisão do autor ou de leitura do código ainda não feita; nada do código foi lido além do esquema (`db/migrations/001_schema.sql`) e das specs existentes.

Registrada em [`melhorias.md`](melhorias.md), funcionalidade 8. Quando for implementada, as regras viram RN- em `03-regras-de-negocio.md`, as histórias entram em `05-historias-de-usuario.md`, as telas em `08-telas.md` e a migração segue a skill `nova-migracao`.

## 1. Problema

Hoje o abastecimento é um lançamento comum (`DESPESA` com categoria "Gasolina", por exemplo). O app sabe **quanto** se gastou, mas não **quanto se rodou** nem **quanto o carro consome**. O autor quer:

- cadastrar veículos e, **opcionalmente**, associar um veículo ao abastecimento (o carro de outra pessoa não deve gerar estatística);
- informar quilometragem e preço do litro ao registrar o gasto com combustível;
- ver estatísticas por período: consumo (km/l), km rodados, custo por km, preço médio do litro e gasto.

## 2. Decisões do autor

| # | Decisão |
|---|---|
| 1 | O veículo é **opcional** no abastecimento. Sem veículo, o lançamento é uma despesa comum e **não entra em nenhuma estatística**. |
| 2 | Veículos são **cadastráveis** pelo usuário (mais de um). |
| 3 | Ao registrar gasto com combustível o app pede **quilometragem** e **preço do litro**. |
| 4 | As estatísticas são **por período** (consumo, km percorridos e afins). |

## 3. Decisões propostas (a validar)

| # | Proposta | Motivo |
|---|---|---|
| P-1 | Os dados do abastecimento ficam em tabela própria `abastecimento`, 1:1 com `lancamento`. `lancamento` não ganha coluna. | Não toca no contrato nem nas consultas do extrato; despesa sem veículo continua idêntica à de hoje. |
| P-2 | Sem veículo, **não existe linha** em `abastecimento` (km e preço não são pedidos nem guardados). | Cumpre a decisão 1 e guarda o mínimo necessário (RNF-11). |
| P-3 | O formulário mostra o bloco "Abastecimento" quando a **categoria é marcada como combustível** (coluna nova `categoria.combustivel`). | O app já classifica por categoria e a sugestão já preenche categoria; não exige um tipo novo. Ver Q-1. |
| P-4 | O campo **tanque cheio** existe, padrão ligado. | O consumo correto só sai entre dois tanques cheios; sem o campo, abastecimento parcial distorce a média (seção 5). |
| P-5 | Litros são **derivados**: `litros = valor ÷ preço do litro`, editáveis. | O usuário informa só o que está na nota (valor, preço, km); a bomba arredonda, por isso o campo pode ser ajustado. |
| P-6 | As estatísticas usam `data_lancamento`, **não** `competencia`. | A competência de cartão de crédito desloca o mês (RN-LAN-03); o carro rodou na data do abastecimento. |
| P-7 | Placa, chassi e modelo **não** são guardados. Só apelido, combustível padrão e situação. | Mínimo necessário; nada disso entra no cálculo. |

## 4. Modelo de dados

Migração na próxima numeração livre no momento de implementar (a 002 é a do token de API; a spec de lançamentos por tipo e os itens M-07, M-10 e M-14 também reservam migração). Só aditiva, compatível com a versão anterior da API.

```sql
CREATE TABLE veiculo (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  usuario_id         integer      NOT NULL,
  nome               varchar(80)  NOT NULL,
  combustivel_padrao varchar(10)  NOT NULL DEFAULT 'GASOLINA',
  ativo              boolean      NOT NULL DEFAULT true,
  criado_em          timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_veiculo PRIMARY KEY (id),
  CONSTRAINT fk_veiculo_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_veiculo_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_veiculo_nome_preenchido CHECK (nome <> ''),
  CONSTRAINT ck_veiculo_combustivel CHECK (combustivel_padrao IN ('GASOLINA','ETANOL','DIESEL','GNV','OUTRO'))
);
CREATE UNIQUE INDEX ux_veiculo_nome_ci ON veiculo (usuario_id, upper(nome));

CREATE TABLE abastecimento (
  lancamento_id integer      NOT NULL,
  usuario_id    integer      NOT NULL,   -- redundante de propósito: toda consulta filtra por ele (RN-ISO)
  veiculo_id    integer      NOT NULL,
  odometro_km   integer      NOT NULL,
  preco_litro   numeric(8,3) NOT NULL,   -- reais por litro, 3 casas (ex.: 5,899)
  litros        numeric(9,3) NOT NULL,
  combustivel   varchar(10)  NOT NULL,
  tanque_cheio  boolean      NOT NULL DEFAULT true,
  CONSTRAINT pk_abastecimento PRIMARY KEY (lancamento_id),
  CONSTRAINT fk_abast_lancamento FOREIGN KEY (lancamento_id) REFERENCES lancamento (id) ON DELETE CASCADE,
  CONSTRAINT fk_abast_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_abast_veiculo FOREIGN KEY (veiculo_id) REFERENCES veiculo (id),
  CONSTRAINT ck_abast_odometro CHECK (odometro_km >= 0),
  CONSTRAINT ck_abast_preco CHECK (preco_litro > 0),
  CONSTRAINT ck_abast_litros CHECK (litros > 0),
  CONSTRAINT ck_abast_combustivel CHECK (combustivel IN ('GASOLINA','ETANOL','DIESEL','GNV','OUTRO'))
);
CREATE INDEX ix_abast_veiculo_km ON abastecimento (usuario_id, veiculo_id, odometro_km);

ALTER TABLE categoria ADD COLUMN combustivel boolean NOT NULL DEFAULT false;
```

- Regras que o `CHECK` não alcança (por envolverem outra tabela) ficam no caso de uso e têm teste: o lançamento é `DESPESA`; veículo e lançamento são do mesmo usuário; veículo ativo na criação.
- Dinheiro continua em centavos inteiros (ADR-03). O preço do litro tem três casas e não cabe em centavos: na API vai como **inteiro em milésimos de real** (5,899 vira `5899`) e litros como **inteiro em mililitros**. Nada de ponto flutuante na soma ou na derivação.
- Derivação: `litrosMl = round(valorCentavos × 10000 ÷ precoMilesimos)`. Exemplo: R$ 200,00 a R$ 5,899 dá `20000 × 10000 ÷ 5899 = 33904` ml (33,904 L).
- Volta: remover `abastecimento`, `veiculo` e a coluna; nenhum dado existente é reescrito. Um `DROP` perde os dados de abastecimento, então o caminho de volta só vale antes de haver uso; depois, a versão anterior simplesmente ignora as tabelas.

**Exclusão de conta.** `veiculo` e `abastecimento` têm `ON DELETE CASCADE` por `usuario_id`; entram na exportação dos dados (RF-CFG-02) e nos testes de exclusão.

**Exclusão de lançamento.** Apaga o abastecimento junto (cascata). Lançamento de fatura fechada continua imutável (RN-LAN-09), inclusive os dados de abastecimento.

## 5. Estatísticas

Todas as contas usam inteiros (centavos, milésimos, mililitros, km) e só o resultado final de uma razão vira decimal, para exibição.

**Segmento de consumo.** Entre dois abastecimentos de **tanque cheio** consecutivos do mesmo veículo (ordenados por data e, no empate, por odômetro):

- `km = odometro_fim − odometro_inicio`;
- `litros = soma dos litros de todos os abastecimentos depois do inicial, até o final inclusive` (parciais entram aqui);
- `consumo = km ÷ litros`.

O primeiro tanque cheio só marca o início; não gera consumo. Parciais depois do último tanque cheio ficam "em aberto" e não entram em consumo até o próximo tanque cheio.

**Atribuição ao período.** Cada segmento pertence ao período (mês, trimestre, ano) da **data do abastecimento que o fecha**. Escolha simples e determinística; um segmento que cruza a virada do mês conta inteiro no mês em que fecha.

| Indicador | Cálculo no período |
|---|---|
| Consumo médio (km/l) | `Σ km ÷ Σ litros` dos segmentos do período (média **ponderada**, nunca média das médias) |
| Km rodados | `Σ (odômetro − odômetro do abastecimento anterior do veículo)` dos abastecimentos do período que têm anterior |
| Gasto com combustível | `Σ valor` dos abastecimentos do período |
| Preço médio do litro | `Σ valor ÷ Σ litros` do período (ponderado) |
| Custo por km | `Σ valor ÷ Σ km` considerando só abastecimentos que têm anterior (mesmo conjunto dos km) |
| Litros | `Σ litros` |
| Nº de abastecimentos | contagem |

Cada indicador mostra o **tamanho da amostra** (nº de segmentos ou abastecimentos). Com menos de dois tanques cheios no período o consumo aparece como "dados insuficientes", e não como zero. Um período com um segmento só não deve passar impressão de média.

**Visão.** Totais do período escolhido, série por mês (barras ou linha, com o componente de gráfico que o projeto já usar *(a confirmar)*) e a lista dos abastecimentos do período, com o consumo de cada segmento. Filtros: veículo (obrigatório; um por vez) e período (últimos 3 e 12 meses, ano, intervalo livre). Agrupamento: mês, trimestre ou ano.

**Combustível misto** (carro flex). O consumo de um segmento é atribuído ao combustível do abastecimento que o fecha. Ver Q-3.

## 6. Contrato da API

Versionado em `/api/v1`, aditivo (cliente anterior continua funcionando).

- `GET /veiculos`, `POST /veiculos`, `PUT /veiculos/:id`, `POST /veiculos/:id/inativar|reativar`, `DELETE /veiculos/:id` (**no molde dos outros cadastros**, não `PATCH`). Nome repetido responde 409 `NOME_DUPLICADO` e exclusão com abastecimento responde 409 `CADASTRO_EM_USO`; a interface oferece inativar.
- `POST /lancamentos` e `PATCH /lancamentos/:id` aceitam `abastecimento` opcional: `{ veiculoId, odometroKm, precoLitro, litros?, combustivel?, tanqueCheio? }`. `litros` ausente é derivado (seção 4); `combustivel` ausente usa o do veículo; `tanqueCheio` ausente é `true`.
- `LancamentoDto` ganha `abastecimento: {...} | null`.
- `GET /veiculos/:id/estatisticas?de=AAAA-MM-DD&ate=AAAA-MM-DD&agrupar=mes|trimestre|ano` devolve `{ totais, serie[], segmentos[] }`, cada item com a amostra.
- Categorias ganham `combustivel` na leitura e na edição.

**Validação (zod em `packages/shared`).** Campos de abastecimento só com `tipo = DESPESA`; recusados com `422` e `code` estável (`ABASTECIMENTO_NAO_APLICAVEL`) em `ESTORNO`, `RECEITA`, `APORTE_RESERVA`, em parcelamento e em recorrência. Outros códigos: `VEICULO_INATIVO`, `ODOMETRO_INCOERENTE`.

**Coerência do odômetro.** O odômetro deve ser **maior** que o do abastecimento anterior do veículo e **menor** que o do seguinte (por data; empate de data por odômetro). Lançamento retroativo é aceito se encaixar entre os vizinhos. Violação responde `422 ODOMETRO_INCOERENTE` com os km vizinhos na mensagem. Ver Q-4.

**Isolamento.** `veiculoId` de outro usuário responde 404 igual ao inexistente (RN-ISO-01..03). `usuario_id` vem do token, nunca do corpo. O admin não vê veículos nem abastecimentos de outros usuários (D-04, RN-USR-08).

## 7. Interface

- **Cadastro de veículos** em Ajustes, junto dos demais cadastros: nome, combustível padrão, inativar. *(Local exato a confirmar.)*
- **Formulário de lançamento.** Quando a categoria é de combustível aparece o bloco "Abastecimento": seletor de veículo com a primeira opção **"Nenhum (não contar nas estatísticas)"**, que é o padrão se o usuário tem mais de um veículo ou nenhum; com um só veículo o padrão é ele. Escolhendo um veículo, abrem km (teclado numérico), preço do litro, tanque cheio (ligado) e, recolhido, litros e combustível. O app sugere o último km conhecido como referência (texto auxiliar, não preenchido).
- **Agilidade.** O valor e a categoria seguem como hoje; o bloco acrescenta dois campos obrigatórios (km, preço). O preço do litro sugere o do último abastecimento do veículo.
- **Tela "Veículo"** (nova, item de navegação *(a confirmar)*) com o seletor de veículo, o seletor de período, os totais, o gráfico e a lista de abastecimentos. Estados vazio ("Sem abastecimentos neste período"), carregando e erro pelo `EstadoConsulta`.
- **Folha do lançamento** mostra o bloco de abastecimento (veículo, km, litros, preço) e permite editar, exceto em fatura fechada.
- **Troca de categoria.** Se a categoria deixa de ser de combustível, o abastecimento é removido com aviso antes de salvar. Ver Q-2.
- Fila offline (ADR-14): o `abastecimento` viaja no mesmo payload e na mesma chave de idempotência. Se o servidor recusar o reenvio por `ODOMETRO_INCOERENTE`, o item segue o fluxo de rejeição já existente da fila *(a confirmar)*.
- Modo 50/30/20 desligado não muda nada aqui; a funcionalidade não menciona esse modo (D-03).

## 8. Regras propostas (a incorporar em `03`)

- **RN-VEI-01** Veículo é cadastro do usuário, com nome único sem diferenciar maiúsculas; pode ser inativado e só é excluído quando não tem abastecimento.
- **RN-VEI-02** O abastecimento é opcional; lançamento sem veículo não tem dado de abastecimento e não entra em estatística.
- **RN-VEI-03** Só `DESPESA` à vista pode ter abastecimento (não em parcelamento nem recorrência).
- **RN-VEI-04** O odômetro de um veículo cresce com a data: cada abastecimento fica entre o anterior e o seguinte.
- **RN-VEI-05** Consumo é calculado entre tanques cheios consecutivos, ponderado por litros, e atribuído ao período da data de quem fecha o segmento (seção 5).
- **RN-VEI-06** As estatísticas usam a data do lançamento, não a competência.
- **RN-VEI-07** Estatística com amostra insuficiente mostra "dados insuficientes", nunca zero.

## 9. Perguntas em aberto

**Respostas do autor (2026-12-18): seguir as recomendações.** Q-1: categoria marcada como combustível, sem o botão alternativo na v1. Q-2: remover o abastecimento com aviso. Q-4: bloquear com `422 ODOMETRO_INCOERENTE` (CA-07). Q-5: elétrico fora da v1. Q-6: sem km inicial. Q-7: ação manual na F5. Q-3 (flex): decidida na F3, só calcula consumo quando os dois tanques cheios do segmento são do mesmo combustível (RN-VEI-06).

- **Q-1** O bloco de abastecimento é disparado pela categoria marcada como combustível (P-3) ou por um botão "Registrar como abastecimento" em qualquer despesa? Recomendação: categoria marcada, mais um botão no formulário para quem não usa categoria *(decidir se vale o segundo caminho na v1)*.
- **Q-2** Ao tirar a categoria de combustível de um lançamento que já tem abastecimento: remover com aviso (recomendado) ou manter o abastecimento?
- **Q-3** Carro flex: consumo único atribuído ao combustível do abastecimento que fecha o segmento (proposto) ou só calcular consumo quando os dois tanques cheios do segmento forem do mesmo combustível? A segunda opção é mais correta e gera menos segmentos.
- **Q-4** Odômetro incoerente: bloquear com `422` (proposto) ou avisar e deixar confirmar, no molde de `confirmarDuplicidade`? Erro de digitação de km é provável no celular; um aviso evitaria travar o registro na hora.
- **Q-5** Elétrico (kWh) fica fora da v1? Recomendação: sim; `combustivel` aceita `OUTRO`.
- **Q-6** Precisa de **km inicial** do veículo no cadastro, para o primeiro abastecimento já gerar km rodados? Recomendação: não; o primeiro tanque cheio é o marco.
- **Q-7** Abastecimentos já existentes e importados (fatura ou CSV) ganham uma ação "Completar abastecimento" depois, ou ficam sem dados? Recomendação: ação manual, na fatia F5.

## 10. Fora do escopo

- Elétrico, manutenção, seguro, IPVA, multas e depreciação.
- Placa, chassi, fotos e documento do veículo.
- Inferir abastecimento do texto da fatura importada (nome do posto).
- Comparação entre veículos na mesma tela.
- Alertas ("consumo piorou").
- Mudança na competência, no resumo do mês ou no 50/30/20: o abastecimento continua sendo a mesma despesa de antes.

## 11. Fatias de entrega

Cada fatia é vertical, entra por branch e PR com a CI verde.

| Fatia | Conteúdo | Migração |
|---|---|---|
| F1 | Cadastro de veículos (API, Ajustes, exportação e exclusão de conta) e `categoria.combustivel` | sim |
| F2 | Registro do abastecimento: zod, caso de uso com coerência de odômetro, bloco no formulário, folha do lançamento, fila offline | não (usa a de F1) |
| F3 | Estatísticas: cálculo no domínio, rota, tela "Veículo" com totais e lista | não |
| F4 | Série por período e gráfico, agrupamento mensal, trimestral e anual | não |
| F5 | Agente (token de API) com `veiculoId`, km e preço; "Completar abastecimento" em lançamentos existentes | não |

F1 e F2 já entregam valor (os dados começam a ser coletados); F3 vem logo depois. Quanto antes F2 entrar, mais histórico as estatísticas terão.

## 12. Definição de pronto

Vale a definição de pronto do projeto (`05-historias-de-usuario.md`) e a global: teste antes do código, lint, typecheck e suíte verdes, sem `any` injustificado, entrada validada na borda, autorização no servidor, estados vazio/carregando/erro, acessibilidade, uso no celular, documentação atualizada no mesmo PR, verificação no app rodando, revisão pelos agentes `revisor-regras-de-negocio` e `revisor-seguranca-isolamento`.

### Critérios de aceitação

Cada critério tem pelo menos um teste automatizado nomeado com o ID.

| ID | Dado / Quando / Então | Fatia |
|---|---|---|
| CA-01 | **Dado** um usuário autenticado, **quando** cria o veículo "Civic", **então** a API responde 201 e ele aparece na lista; nome repetido (mesmo com outra caixa) responde 422. | F1 |
| CA-02 | **Dado** um veículo com abastecimentos, **quando** o usuário tenta excluí-lo, **então** a API responde 409 e oferece inativar; sem abastecimentos, a exclusão funciona. | F1 |
| CA-03 | **Dado** um veículo inativo, **quando** se cria um abastecimento nele, **então** a API responde 422 `VEICULO_INATIVO`; os já existentes continuam visíveis. | F1, F2 |
| CA-04 | **Dado** uma despesa na categoria marcada como combustível, **quando** é criada **sem** veículo, **então** é gravada normalmente, sem linha em `abastecimento`, e não aparece em nenhuma estatística. | F2 |
| CA-05 | **Dado** uma despesa de combustível com veículo, km 45.000 e preço 5.899, valor R$ 200,00, **quando** é criada, **então** `litros` é 33,904 e o abastecimento é gravado como tanque cheio. | F2 |
| CA-06 | **Dado** `litros` informado, **quando** é diferente do derivado, **então** vale o informado. | F2 |
| CA-07 | **Dado** abastecimentos nos km 45.000 e 45.600, **quando** se registra um com km 45.300 de data **posterior** ao de 45.600, **então** a API responde 422 `ODOMETRO_INCOERENTE`; com data entre os dois, é aceito. | F2 |
| CA-08 | **Dado** um abastecimento com `tipo` diferente de `DESPESA`, ou em parcelamento ou recorrência, **quando** é enviado, **então** a API responde 422 `ABASTECIMENTO_NAO_APLICAVEL`. | F2 |
| CA-09 | **Dado** o veículo de outro usuário, **quando** o `veiculoId` é enviado ou o veículo é consultado, **então** a API responde 404 igual ao inexistente (RN-ISO-01..03). | F1, F2, F3 |
| CA-10 | **Dado** um lançamento com abastecimento, **quando** é excluído, **então** o abastecimento some junto; em fatura fechada a exclusão e a edição seguem recusadas (RN-LAN-09). | F2 |
| CA-11 | **Dado** que a categoria deixa de ser de combustível, **quando** o usuário salva a edição, **então** o app avisa antes e o abastecimento é removido (conforme Q-2). | F2 |
| CA-12 | **Dado** tanques cheios nos km 1.000, 1.500 e 2.100 com 40 L e 50 L abastecidos depois de cada um, **quando** se calcula o consumo, **então** o primeiro segmento é 500 ÷ 40 = 12,50 km/l e o segundo 600 ÷ 50 = 12,00 km/l. | F3 |
| CA-13 | **Dado** um abastecimento parcial entre dois tanques cheios, **quando** se calcula o consumo, **então** os litros do parcial entram no segmento e o parcial não gera segmento próprio. | F3 |
| CA-14 | **Dado** dois segmentos no mesmo mês (500 km com 40 L e 600 km com 50 L), **quando** se calcula o consumo do mês, **então** o resultado é 1.100 ÷ 90 = 12,22 km/l (ponderado), não a média 12,25. | F3 |
| CA-15 | **Dado** só um tanque cheio no período, **quando** se pede o consumo, **então** a resposta é "dados insuficientes" (nulo), nunca zero. | F3 |
| CA-16 | **Dado** um abastecimento pago no crédito em 28/12 com competência de janeiro, **quando** se pede o período de dezembro, **então** ele conta em dezembro (RN-VEI-06). | F3 |
| CA-17 | **Dado** um segmento que começa em 28/11 e fecha em 03/12, **quando** se agrupa por mês, **então** o segmento conta inteiro em dezembro. | F3 |
| CA-18 | **Dado** abastecimentos sem veículo (carro de terceiros), **quando** se pede qualquer estatística, **então** nenhum deles entra nos totais. | F3 |
| CA-19 | **Dado** um período sem abastecimentos, **quando** a tela abre, **então** mostra o estado vazio e nenhum erro. | F3 |
| CA-20 | **Dado** o formulário aberto com categoria de combustível e dois veículos, **quando** o usuário não escolhe veículo, **então** o envio funciona sem km e sem preço; escolhendo veículo, km e preço passam a ser obrigatórios. | F2 |
| CA-21 | **Dado** a fila offline, **quando** um abastecimento é registrado sem rede e reenviado, **então** é gravado uma única vez, com a mesma chave de idempotência. | F2 |
| CA-22 | **Dado** a exclusão da conta e a exportação dos dados, **quando** executadas, **então** veículos e abastecimentos são removidos e exportados respectivamente. | F1, F2 |
| CA-23 | **Dado** o token de agente, **quando** cria um lançamento com `veiculoId`, km e preço, **então** o abastecimento é gravado com as mesmas validações do app. | F5 |

Caminhos de erro e de borda cobertos: veículo ausente (CA-04, CA-18, CA-20), odômetro incoerente e retroativo (CA-07), tipo e contexto não aplicáveis (CA-08), tanque parcial (CA-13), amostra insuficiente (CA-15), competência diferente da data (CA-16), virada de mês (CA-17), isolamento (CA-09), fatura fechada (CA-10), reenvio offline (CA-21).

## 13. Itens a confirmar no código antes de começar

1. Onde ficam hoje os cadastros em Ajustes e qual o molde (`ListaCadastro.tsx`) para o cadastro de veículos.
2. Como `FormLancamento.tsx` organiza campos condicionais e se a categoria sugerida já aciona o bloco.
3. Qual componente de gráfico o app já usa (ou se é necessário um simples em SVG).
4. Como a fila offline trata rejeição do servidor no reenvio (CA-21 e o aviso de `ODOMETRO_INCOERENTE`).
5. Como `criar-lancamento.ts` e `atualizar-lancamento.ts` compõem a transação, para gravar o abastecimento na mesma Unit of Work.
6. Qual migração é a próxima livre quando a implementação começar.


## Design escolhido (2026-12-18)

Opção **A** de `docs/design/veiculo/` (painel de indicadores): cadastro na aba Veículos, bloco "Abastecimento" no formulário com o preço sugerido pelo último abastecimento e a tela Veículo em Mais › Planejamento. Os protótipos B e C ficam como referência. Da A só o consumo tem gráfico (F4 amplia a série para km, gasto e preço).
