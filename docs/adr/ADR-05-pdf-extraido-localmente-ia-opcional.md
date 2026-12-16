# ADR-05: Extrair a fatura localmente; IA só como fallback opcional

- **Status:** Aceito (parcial: IA não implementada)
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-06, Q-01, Q-07, RF-FAT-04, RN-FAT-19

## Contexto

A fatura em PDF contém dados financeiros sensíveis. Enviar o conteúdo a um modelo de linguagem teria custo, risco de privacidade e resultado variável. Faturas reais de cada emissor ainda não foram fornecidas (Q-01), e a decisão sobre enviar conteúdo à API da Anthropic está em aberto (Q-07).

## Decisão

O texto do PDF é extraído **no servidor**, com `unpdf`, e interpretado por um `FaturaParser`. O `ParserRegistry` escolhe um leitor específico do emissor, se houver, ou o genérico (`dd/mm descrição valor`). Um fallback com IA continua previsto como opção por usuário, desligada por padrão, mas **não foi implementado**: nenhuma porta nem chamada existe.

## Alternativas consideradas

- **IA como caminho principal:** cobre emissores desconhecidos, mas envia dados sensíveis a terceiros, custa por fatura e não é determinística.
- **Só leitores por emissor:** o mais preciso, mas depende de PDFs reais que ainda não chegaram.

## Consequências

**Boas**

- Nada sai do servidor.
- Resultado determinístico e testável com PDFs sintéticos.
- O registro já permite plugar leitores de C6, PicPay e Mercado Pago sem tocar no resto.

**Custos e riscos**

- Só existe o leitor genérico; ele pode errar em layouts reais e depende de conferência manual (a própria tela de conferência cobre isso).
- O `ParserRegistry` com uma única implementação é, por ora, uma abstração para um futuro ainda não entregue; ela custa pouco e existe por causa de Q-01.
- A coluna `fatura.metodo_extracao` aceita `LLM`, mas o código grava sempre `PARSER`; `parametro_usuario.usar_llm` é uma preferência sem efeito hoje.

## Evidência no código

- `apps/api/src/modules/statement/domain/parser/` (`fatura-parser.ts`, `parser-generico.ts`, `registry.ts`)
