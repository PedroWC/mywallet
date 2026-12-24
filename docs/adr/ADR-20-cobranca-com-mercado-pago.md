# ADR-20: Cobrança pelo Mercado Pago, com a vigência decidida pelo Extrato

- **Status:** Aceito
- **Data:** 2026-12-24
- **Relacionados:** `docs/superpowers/specs/2026-12-24-t2-o7-cobranca-design.md`, D-13, RN-COB-01..10, ADR-18, ADR-07

## Contexto

O Extrato tem planos com limites (ADR-18), mas nenhuma forma de cobrar. É preciso receber por cartão e Pix sem guardar dado de pagamento, sem perder pagamento quando um aviso falha e sem tirar acesso de quem pagou.

## Decisão

1. **Mercado Pago**, escolha do autor. Cartão pela API de assinaturas, que renova sozinha; Pix pelo Checkout Pro, um pagamento por mês. A pessoa sempre paga na página do Mercado Pago.
2. **A vigência é nossa.** `assinatura.pago_ate` é recalculado das cobranças pagas, e o plano efetivo é calculado na leitura, como a cortesia.
3. **Webhook é só aviso.** Assinatura conferida, id guardado, resposta 200 e consulta à API para saber o estado. Conferência diária cobre avisos perdidos.
4. **Fila em tabela** para cancelar e reembolsar, com nova tentativa e chave de idempotência.
5. **Porta `GatewayDePagamento`** no módulo novo `billing`. O domínio não conhece o Mercado Pago.
6. **Segue uma linha de assinatura por usuário**, o que responde às duas reavaliações do ADR-18: o histórico está em `cobranca`, e não há contador de criações, porque o preço é fixo e não por uso.

## Alternativas consideradas

- **Asaas:** aceita Pix, boleto e cartão em assinaturas pela API. Era a recomendação técnica, por cobrir Pix recorrente.
- **Stripe:** o suporte informa que contas brasileiras não têm Pix recorrente.
- **Só Pix manual:** mais barato, mas depende do admin a cada pagamento. Fica como caminho reserva.
- **Confiar no corpo do webhook:** menos chamadas, mas a assinatura não cobre o corpo.
- **SDK oficial:** é uma dependência a mais para poucas chamadas HTTP.

## Consequências

- Boas: nenhum dado de cartão no servidor; trocar de gateway afeta um adaptador; queda do gateway não derruba acesso.
- Custos: Pix exige ação da pessoa todo mês, porque o [Mercado Pago não oferece Pix Automático em assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/how-tos/payment-methods-by-country); mais tabelas e rotinas em segundo plano.
- Riscos: pontos da documentação ainda sem prova (V1 a V8 da spec), a conferir com contas de teste **antes de ligar a venda** (faltam V1, aviso de assinatura, e V8, texto da assinatura do webhook); taxas não comparadas.
- Caminho de volta: desligar a venda não afeta quem já paga. Trocar de gateway exige que cada assinante no cartão autorize de novo.
