# 07 — Fluxos

## 1. Login e renovação de sessão

```mermaid
sequenceDiagram
  actor U as Usuário
  participant W as Web (PWA)
  participant A as API
  participant D as PostgreSQL
  U->>W: e-mail e senha
  W->>A: POST /auth/login
  A->>D: busca usuário, verifica status e bloqueio
  alt credenciais válidas
    A->>D: grava refresh token (hash) e zera falhas
    A-->>W: access token + cookie refresh
    W-->>U: tela inicial
  else inválidas
    A->>D: registra falha do par e-mail/IP (atraso a partir da 4ª, RN-USR-14)
    A-->>W: 401 problem+json
  end
  Note over W,A: access token expira em 15 min
  W->>A: POST /auth/refresh (cookie)
  A->>D: consome o token e emite um novo
  alt token já consumido
    A->>D: revoga a família
    A-->>W: 401
  else válido
    A-->>W: novo access token + novo cookie
  end
```

## 2. Convite e aceite

```mermaid
sequenceDiagram
  actor Ad as Admin
  actor C as Convidado
  participant A as API
  participant D as PostgreSQL
  participant M as SMTP
  Ad->>A: POST /admin/convites (e-mail, papel, validade)
  A->>D: valida e-mail livre, grava hash do token
  A->>M: envia link (se SMTP disponível)
  A-->>Ad: convite + link para cópia
  C->>A: GET /convites/{token}
  A->>D: valida hash, validade e uso
  A-->>C: e-mail do convite
  C->>A: POST /convites/{token}/aceitar (nome, senha)
  A->>D: cria usuário, onboarding, marca convite usado
  A-->>C: sessão autenticada
```

## 3. Lançamento rápido

```mermaid
flowchart TD
  A([Toca +]) --> B[Digita valor]
  B --> C[Digita estabelecimento]
  C --> D{Histórico do<br/>estabelecimento?}
  D -- sim --> E[Pré-preenche categoria,<br/>meio e responsável]
  D -- não --> F[Usa último meio<br/>e titular]
  E --> G[Ajusta o que quiser]
  F --> G
  G --> H[API calcula competência]
  H --> I{Possível<br/>duplicidade?}
  I -- sim --> J[Mostra lançamento parecido]
  J --> K{Salvar<br/>mesmo assim?}
  K -- não --> G
  K -- sim --> L[Grava lançamento]
  I -- não --> L
  L --> M([Volta à tela anterior<br/>e atualiza o resumo])
```

## 4. Geração de fixos do mês

```mermaid
flowchart TD
  A([Abre o mês]) --> B{Fixos já<br/>gerados?}
  B -- sim --> Z([Mostra resumo])
  B -- não --> C[Aviso: Gerar fixos]
  C --> D[Lista recorrências ativas<br/>na competência]
  D --> E[Usuário confirma]
  E --> F[Transação: cria um lançamento<br/>por recorrência sem duplicar]
  F --> G{Valor variável?}
  G -- sim --> H[Marca a confirmar]
  G -- não --> I[Segue]
  H --> Z
  I --> Z
```

## 5. Conferência da fatura

```mermaid
sequenceDiagram
  actor U as Usuário
  participant W as Web
  participant A as API
  participant P as Parser
  participant D as PostgreSQL
  U->>W: escolhe cartão, mês e PDF
  W->>A: POST /faturas/importar (multipart)
  A->>A: valida tipo, tamanho e hash
  A->>D: hash já existe?
  alt já importado
    A-->>W: 409 FATURA_JA_IMPORTADA
  else novo
    A->>P: extrair(texto do PDF)
    alt layout reconhecido
      P-->>A: itens + total
    else não reconhecido
      A-->>W: oferece fallback com LLM (se habilitado)
    end
    A->>A: valida soma dos itens x total
    A->>D: lê lançamentos candidatos
    A->>A: aplica regras de casamento
    A->>D: grava fatura e itens (transação)
    A-->>W: fatura + resumo por status
  end
  U->>W: resolve itens (confirmar, criar, ajustar, ignorar)
  W->>A: PATCH /faturas/{id}/itens/{itemId}
  A->>D: atualiza vínculo e lançamento
  A-->>W: resumo recalculado
  U->>W: fechar fatura
  W->>A: POST /faturas/{id}/fechar
  A->>D: valida pendências, grava nota se houver diferença
  A-->>W: fatura FECHADA
```

## 6. Estados do item de fatura

```mermaid
stateDiagram-v2
  [*] --> PENDENTE: extraído
  PENDENTE --> CONFERIDO: regra exata ou parcela
  PENDENTE --> PROVAVEL: regra provável
  PENDENTE --> DIVERGENTE: regra divergente
  PENDENTE --> SO_NA_FATURA: sem candidato
  PENDENTE --> DUPLICADO: repetição
  PENDENTE --> IGNORADO: pagamento ou saldo anterior
  PROVAVEL --> CONFERIDO: usuário confirma
  DIVERGENTE --> CONFERIDO: usuário ajusta lançamento
  SO_NA_FATURA --> CONFERIDO: usuário cria ou vincula lançamento
  DUPLICADO --> CONFERIDO: compra repetida válida
  DUPLICADO --> IGNORADO: cobrança duplicada
  SO_NA_FATURA --> IGNORADO: usuário ignora
  CONFERIDO --> PENDENTE: desfazer
  IGNORADO --> PENDENTE: desfazer
```

## 7. Estados da fatura

```mermaid
stateDiagram-v2
  [*] --> EM_CONFERENCIA: importada
  EM_CONFERENCIA --> EM_CONFERENCIA: nova importação substitui itens
  EM_CONFERENCIA --> FECHADA: sem pendências (nota se houver diferença)
  FECHADA --> EM_CONFERENCIA: reabrir
```

## 8. Parcelamento

```mermaid
flowchart TD
  A([Parcelar]) --> B[Informa estabelecimento, valor da parcela,<br/>número de parcelas, data, meio, responsável]
  B --> C[API calcula a primeira competência]
  C --> D[Mostra prévia 1/N ... N/N]
  D --> E{Confirma?}
  E -- não --> B
  E -- sim --> F[Transação: grava parcelamento<br/>e N lançamentos]
  F --> G([Parcelas aparecem nos meses futuros])
```

## 9. Acerto com responsável

```mermaid
flowchart TD
  A([A receber]) --> B[Escolhe o responsável]
  B --> C[Vê saldo e extrato]
  C --> D{Ação}
  D -- registrar acerto --> E[Valor, data e sentido]
  E --> F[Grava acerto]
  F --> G[Recalcula saldo]
  D -- copiar resumo --> H[Gera texto com itens e saldo]
  H --> I([Área de transferência])
  G --> C
```

## 10. Importação da planilha

```mermaid
flowchart TD
  A([Envia .xlsx]) --> B[Lê abas mensais<br/>e ignora resumo e parâmetros]
  B --> C[Lista valores de Proprietário]
  C --> D[Usuário mapeia para meio e responsável]
  D --> E[Prévia: lidas, a importar,<br/>ignoradas, pendências]
  E --> F{Confirma?}
  F -- não --> D
  F -- sim --> G[Transação: grava lançamentos<br/>com chave de idempotência]
  G --> H([Relatório final])
```

## 11. Pagamento do plano (T2-O7, ADR-20)

```mermaid
sequenceDiagram
    actor P as Pessoa
    participant W as Web
    participant A as API
    participant M as Mercado Pago
    P->>W: escolhe cartão ou Pix
    W->>A: POST /eu/assinatura/contratar
    A->>A: grava a cobrança ou assinatura PENDENTE
    A->>M: cria o checkout (fora de transação)
    A-->>W: link
    P->>M: paga na página dele
    par aviso
        M->>A: webhook assinado (só ids)
        A->>A: confere a assinatura, enfileira e responde 200
        A->>M: consulta o recurso
        A->>A: trava a conta, marca PAGA e recalcula o prazo
    and volta ao app
        M-->>W: /mais/plano?retorno=pagamento
        W->>A: POST /eu/assinatura/conferir
        A->>M: consulta a pendência da pessoa
    end
    Note over A,M: falha na consulta adia e tenta de novo, e a conferência diária cobre aviso perdido
```
