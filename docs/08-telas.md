# 08 — Telas

Mobile first (360 a 430 px de largura). Navegação principal por barra inferior. Textos em pt-BR.

## 1. Mapa de navegação

```mermaid
flowchart TD
  L[S-01 Login] --> M
  CV[S-02 Aceitar convite] --> M
  RS[S-03 Recuperar senha] --> L
  subgraph Barra["Barra inferior"]
    M[S-04 Mês]
    LS[S-06 Lançamentos]
    N((S-05 Novo lançamento))
    F[S-10 Faturas]
    MA[S-14 Mais]
  end
  M --> LS
  LS --> D[S-07 Detalhe do lançamento]
  F --> IF[S-11 Importar fatura]
  IF --> CF[S-12 Conferência]
  CF --> IT[S-13 Item da fatura]
  MA --> FX[S-08 Fixos]
  MA --> PC[S-09 Parcelas]
  MA --> AR[S-15 A receber]
  AR --> AR2[S-16 Responsável e acerto]
  MA --> RV[S-17 Reserva]
  MA --> AN[S-18 Anual]
  MA --> CD[S-19 Cadastros]
  MA --> CG[S-20 Configurações]
  CG --> IM[S-21 Importar planilha]
  MA --> AD[S-22 Admin]
  AD --> AU[S-23 Usuários]
  AD --> AC[S-24 Convites]
  AD --> AA[S-25 Auditoria]
```

A aba "Admin" só aparece para `ADMIN`, `SUPORTE` e `FINANCEIRO`, e cada um vê nela só o que pode usar (RN-PAP-01). O endereço direto do resto mostra "Acesso negado", com link de volta; `USER` vai para o Mês. As telas S-15 a S-18 e S-22 a S-25 ficam dentro de "Mais".

## 2. Catálogo de telas

| ID | Tela | Objetivo | Requisitos | Histórias |
|---|---|---|---|---|
| S-01 | Login | Entrar com e-mail e senha | RF-AUT-01 a 04 | HU-01 |
| S-02 | Aceitar convite | Criar conta pelo link | RF-USR-02 | HU-04 |
| S-03 | Recuperar senha | Pedir e concluir a redefinição | RF-AUT-05 | HU-02 |
| S-04 | Mês | Resumo, indicadores, tetos por categoria (opcional), barras 50/30/20 (opcional), atalhos | RF-MES-01 a 09, RF-ORC, RF-TET | HU-16, HU-17, HU-35 |
| S-05 | Novo lançamento | Folha de entrada rápida | RF-LAN-01 a 08 | HU-09, HU-10 |
| S-06 | Lançamentos | Lista por dia com "Total do dia", filtros e total | RF-LAN-09, 14 | HU-12 |
| S-07 | Detalhe do lançamento | Leitura; Editar e Mais ações (duplicar, estornar, excluir) em folha | RF-LAN-03 | HU-11 |
| S-08 | Fixos | Cadastrar e gerar fixos | RF-REC | HU-13, HU-14 |
| S-09 | Parcelas | Parcelamentos e parcelas a vencer | RF-PAR | HU-15 |
| S-10 | Faturas | Lista por cartão e mês, com status | RF-FAT-01, 11 | HU-18, HU-22 |
| S-11 | Importar fatura | Escolher meio, mês e PDF | RF-FAT-01 a 05 | HU-18 |
| S-12 | Conferência | Resumo e abas por status | RF-FAT-06 a 14 | HU-19, HU-21, HU-22 |
| S-13 | Item da fatura | Ações sobre um item | RF-FAT-08 | HU-20 |
| S-14 | Mais | Menu secundário | — | — |
| S-15 | A receber | Saldos por responsável | RF-ARE-01 | HU-23 |
| S-16 | Responsável e acerto | Extrato e registro de acerto | RF-ARE-02, 03 | HU-23 |
| S-17 | Reserva | Saldo, meta e evolução | RF-RES | HU-24 |
| S-18 | Anual | Relatório por mês | RF-REL | HU-26 |
| S-19 | Cadastros | Meios, responsáveis, categorias (com teto por mês, opcional) | RF-CAD, RF-TET-02 | HU-06 a 08, HU-35 |
| S-20 | Configurações | Índice com subpáginas: preferências (com os lembretes de vencimento por e-mail, RN-LEM-01, e o teto por categoria), meus dados, senha, sessões, agentes, importar | RF-CFG, RF-AUT-06, RF-TET-01 | HU-17, HU-27, HU-34, HU-35 |
| S-21 | Importar planilha | Mapear e importar | RF-IMP | HU-25 |
| S-22 | Admin | Atalhos de administração, conforme o papel; o painel operacional é só do `ADMIN` | RF-USR | — |
| S-23 | Usuários | Bloquear, desbloquear, alterar papel, excluir; ações conforme o papel de quem usa | RF-USR-04 a 10 | HU-05 |
| S-24 | Convites | Criar, revogar, reemitir | RF-USR-01, 03 | HU-03 |
| S-25 | Auditoria | Eventos administrativos | RF-USR-08 | HU-05 |
| S-27 | Etiquetas (Mais → Etiquetas) | Cadastro, quantidade e total de cada evento; o nome leva à lista filtrada | RF-LAN-16 | HU-33 |
| S-28 | Criar conta e lista de espera (`/cadastro`) | Pública: e-mail, aceite e hCaptcha; muda conforme o modo (fechado, lista ou aberto) | RN-ABE, RN-TER | — |
| S-29 | Confirmar cadastro (`/confirmar-cadastro/:token`) | Pública: mostra o e-mail, avisa para continuar só se ele for seu e define nome e senha | RN-ABE-03 | — |
| S-30 | Termos e privacidade (`/termos`, `/privacidade`) e aceite da versão nova | Texto vigente; o aceite ocupa o lugar do app até ser dado | RN-TER | — |
| S-31 | Admin → Cadastro | Modo, teto, o que falta para abrir, lista de espera e liberação de convites | RN-ABE | — |
| S-32 | Planos (`/planos`) | Pública: comparação dos planos com preço, teste, desistência e quem vende; sem venda, só diz que não está disponível | RN-COB-01, D-13 | — |
| S-33 | Meu plano (`/mais/plano`) | Plano, prazo e uso; contratar por cartão ou Pix, cupom, cobranças, cancelar renovação e desistir | RN-PLA-05, RN-COB, RN-TES-02 | — |
| S-34 | Admin → Cobrança | Ligar a venda e o que falta, teste, carência, cupons e cobranças do serviço; o pagamento manual fica em Usuários | RN-COB, D-13 | — |
| S-35 | Admin → Métricas (`/mais/admin/metricas`) | Pagantes e receita recorrente de hoje; cadastros, cancelamentos, ativação, conversão do teste e recebido em 6 meses, um quadro por métrica | RF-USR-11, RN-MET | — |
| S-26 | Falha inesperada | Tela de último recurso do `ErrorBoundary`: mensagem em pt-BR, código da ocorrência e botão "Recarregar" (sem texto técnico) | RNF-31 | — |

## 3. Wireframes das telas principais

### S-04 — Mês

Ordem definida em `docs/10-design-system.md` §5. Regras: RN-MES-07 e RN-MES-08. Requisitos: RF-MES-01 a 09.

```text
┌──────────────────────────────────┐
│ ‹   Dezembro 2026   ›        ⚙   │
├──────────────────────────────────┤
│ Em dezembro você ainda pode      │
│ gastar                           │
│ R$ 1.128,96                      │
│ 14 dias restantes, contando hoje │
│ R$ 80,64 por dia                 │
│ Ritmo atual R$ 94,40/dia         │
│ ⚠ Acima do limite                │
│ Você já usou 46% da renda e o mês│
│ está em 55%. Projeção R$ 3.480,00│
├──────────────────────────────────┤
│ Tetos do mês         Editar tetos│
│ Só o que é seu.  (só se ligado)  │
│ ⚠ Farmácia              Passou › │
│   Excedido, 111%        R$ 28,90 │
│   R$ 278,90 de R$ 250,00         │
│ ✓ 8 dentro do teto       Mostrar │
├──────────────────────────────────┤
│ ⚠ Pendências                     │
│ Fixos ainda não gerados [ Gerar ]│
│ 3 sem categoria     [ Classificar]│
├──────────────────────────────────┤
│ Calendário do mês                │
│  D  S  T  Q  Q  S  S             │
│  1  2  3  4  5  6  7   (gasto   │
│  ...        dia contra o limite) │
├──────────────────────────────────┤
│ Reserva do mês › │ Mês anterior  │
├──────────────────────────────────┤
│ Para onde foi       Ver lançamentos│
│ Mercado       ██████░░   R$ 810  │
├──────────────────────────────────┤
│ [ Por cartão | Por responsável ] │
│ C6 crédito            R$ 949,06  │
│ Ana (a receber)       R$ 200,00  │
├──────────────────────────────────┤
│ 50/30/20  Opcional (só com o modo)│
├──────────────────────────────────┤
│ Exportar CSV do mês              │
├──────────────────────────────────┤
│ Mês  Lanç.   ( + )   Faturas Mais│
└──────────────────────────────────┘
```

Estados: carregando (esqueleto dos cartões), vazio ("Nada lançado em dezembro ainda. Comece pela sua renda: assim o app calcula quanto dá para gastar por dia.", com botão "Novo lançamento"), erro (mensagem com "Tentar de novo").

### S-05 — Novo lançamento (folha inferior)

```text
┌──────────────────────────────────┐
│ Novo lançamento              ✕   │
│ [Despesa][Receita][Estorno][Res.]│
│                                  │
│          R$ 0,00                 │
│                                  │
│ Estabelecimento                  │
│ [ Comper_____________________ ]  │
│ Meio     [ C6 crédito        ▾ ] │
│ Quem     [ Eu                ▾ ] │
│ Data     [ Hoje, 07/12       ▾ ] │
│ Categoria[ Mercado           ▾ ] │
│ Fatura de 01/2027  (editar)      │
│ ▸ Mais opções (obs., reserva,    │
│   parcelar)                      │
│ [ Salvar ]        [ Salvar e novo]│
├──────────────────────────────────┤
│ 1 2 3 / 4 5 6 / 7 8 9 / , 0 ⌫    │
└──────────────────────────────────┘
```

Regras: foco inicial no valor; "Salvar" desabilitado até haver valor e estabelecimento; chips de sugestão aparecem sob o estabelecimento.

### S-06 — Lançamentos

```text
┌──────────────────────────────────┐
│ Lançamentos        🔍  ☰ filtros │
│ [C6 ✕] [Eu ✕] [Sem categoria ✕]  │
│ Total do filtro      R$ 1.240,50 │
├──────────────────────────────────┤
│ 06/12  Chaleira elétrica         │
│        C6 · Eu · Desejos  54,99 ✓│
│ 06/12  Pizza com Ana             │
│        C6 · Eu            89,78  │
│ 25/06  gta6 02/04                │
│        C6 · Eu           112,47 ✓│
└──────────────────────────────────┘
```

Indicadores: ✓ conferido; ⏳ "a confirmar"; 🔒 em fatura fechada. Deslizar revela editar e excluir. Depois de excluir (aqui ou no detalhe), o aviso "Excluído. Desfazer" fica 8 s na tela; ao desfazer, "Lançamento de volta."; se não der mais, "Não dá mais para desfazer esta exclusão." (HU-11 #5, RN-LAN-13).

### S-12 — Conferência da fatura

```text
┌──────────────────────────────────┐
│ ‹ Fatura C6 · 12/2026            │
│ Total da fatura     R$ 2.803,73  │
│ Total lançado       R$ 2.754,12  │
│ Diferença           R$    49,61  │
│ [Conf. 41][Prov. 3][Div. 2]      │
│ [Só fatura 4][Dup. 1][Ignor. 6]  │
│ Não apareceu na fatura (2)       │
├──────────────────────────────────┤
│ ⚠ Divergente                     │
│ 09/12 Drogaria         R$ 12,50  │
│ App: Drogaria          R$ 7,50   │
│ [ Ajustar lançamento ] [Ignorar] │
├──────────────────────────────────┤
│ ● Só na fatura                   │
│ 11/12 Food to save     R$ 20,51  │
│ [ Criar lançamento ]  [Ignorar]  │
├──────────────────────────────────┤
│ [ Fechar fatura ] (desabilitado) │
└──────────────────────────────────┘
```

Regras: o botão "Fechar fatura" só habilita sem pendências; os chips filtram a lista; cada ação atualiza o resumo do topo sem recarregar a tela.

### S-16 — Responsável e acerto

```text
┌──────────────────────────────────┐
│ ‹ Mãe                            │
│ Ela deve a você      R$ 82,90    │
│ [ Registrar acerto ] [ Copiar ]  │
├──────────────────────────────────┤
│ 10/12  Presente pai   350,00     │
│ 10/12  Pix recebido  −267,10  ✓  │
└──────────────────────────────────┘
```

### S-23 — Usuários (Admin)

```text
┌──────────────────────────────────┐
│ ‹ Usuários                  [+]  │
│ Pedro  · ADMIN · Ativo           │
│ Último acesso: hoje 08:12        │
│ Ana    · USER  · Ativo        ⋮  │
│ Léo    · USER  · Bloqueado    ⋮  │
│ ⋮ → Bloquear / Desbloquear /     │
│     Alterar papel /              │
│     Link de redefinição /        │
│     Limites do token de API /    │
│     Excluir                      │
│ Aviso: dados financeiros não     │
│ ficam visíveis ao administrador. │
└──────────────────────────────────┘
```

Alterar papel (RN-PAP): abre as quatro opções com a explicação de cada uma; Esc cancela e o foco volta ao botão de ações. Quem não é `ADMIN` não tem ações em conta administrativa. O `SUPORTE` vê "Enviar redefinição de senha" e a confirmação de envio, nunca o link.

Limites do token de API (RN-USR-13): o item do menu abre um diálogo inline modal com o limite de hoje ("Hoje: 20 por minuto e 300 por dia."), os campos "Por minuto" e "Por dia" (vazio = padrão do papel) e "Salvar limites". Foco no primeiro campo, foco preso, Esc cancela e o foco volta ao botão de ações.

### Fila offline de lançamentos (RF-LAN-13, HU-28..30, ADR-14)

- **Faixa de pendentes** nas telas autenticadas (`role="status"`): "N lançamentos aguardando envio" e, se houver, "N precisa(m) da sua atenção". Some com a fila vazia. Itens parados há mais de 25 dias ganham aviso.
- **Selo na lista (S-06):** lançamentos da fila aparecem no topo com "Aguardando envio" ou "Precisa de atenção" (texto, não só cor).
- **Item que precisa de atenção:** mostra o motivo do servidor. Duplicidade: "Salvar mesmo assim" e "Descartar". Outros erros: "Editar" e "Descartar" (botão de perigo, com confirmação).
- **Salvar offline (S-05):** em vez do aviso de sucesso, "Guardado no aparelho. Será enviado quando a rede voltar." Sem armazenamento local ou sem cadastros carregados neste aparelho, a folha explica por que não dá para lançar offline.
- **Sair com itens pendentes (S-20):** confirmação de perigo avisando que eles serão perdidos.

## 4. Padrões de interface

- Barra inferior fixa com 5 posições; o "+" central é o gatilho do lançamento rápido.
- Valores em BRL com separador de milhar. Receitas em tom neutro positivo, despesas em tom neutro, alertas em âmbar e vermelho. A cor nunca é o único indicador (ícone e texto acompanham).
- Alvos de toque ≥ 44 px. Ações destrutivas pedem confirmação na própria tela.
- Estados padrão em toda lista: carregando (esqueleto), vazio (mensagem e ação), erro (mensagem e "Tentar de novo").
- Tema claro e escuro conforme o sistema.
- Foco visível, rótulos em todos os campos, mensagens de erro ligadas ao campo (`aria-describedby`).
- O modo 50/30/20 desligado remove da interface: barras (S-04), campo de grupo (S-19), seção "Orçamento" em S-20 só mostra o interruptor.
- O teto por categoria desligado remove da interface o bloco "Tetos do mês" (S-04) e o campo de teto (S-19); em S-20, "Preferências" só mostra o interruptor (RN-TET-01).
- **Tetos do mês (S-04, HU-35):** do maior uso para o menor. Até 5 tetos, todos aparecem; acima disso, os que estão dentro do limite ficam recolhidos em "N dentro do teto", com "Mostrar". Cada linha leva aos lançamentos da categoria no mês. Com "incluir terceiros no saldo", a legenda é "Inclui os gastos de terceiros.". Ligado e sem teto, convida a definir o primeiro (em mês passado, só informa). O mês sem nenhum lançamento mostra só a orientação inicial.
- **Teto no cadastro da categoria (S-19):** em branco = sem teto. Se a categoria for criada e o teto falhar, a folha continua aberta na edição dela com "Categoria criada, mas o teto não foi salvo. Tente de novo."

## 5. Mensagens-chave

| Situação | Texto |
|---|---|
| Login inválido | E-mail ou senha inválidos. |
| Conta suspensa | Acesso suspenso. Fale com o administrador. |
| Bloqueio temporário | Muitas tentativas. Tente de novo em {mm:ss}. |
| Fatura repetida | Este PDF já foi importado em {data}. |
| Soma diferente | A soma dos itens difere do total da fatura em {valor}. |
| Possível duplicidade | Já existe um lançamento igual em {data}. Salvar mesmo assim? |
| Fatura fechada | Fatura fechada. Reabra para editar este lançamento. |
| Guardado offline | Guardado no aparelho. Será enviado quando a rede voltar. |
| Ação sem rede | Sem conexão. Esta ação precisa de internet. |
| Último administrador | O sistema precisa de ao menos um administrador ativo. |
