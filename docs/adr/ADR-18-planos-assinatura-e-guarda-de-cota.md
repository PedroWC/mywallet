# ADR-18: Planos, assinatura e `GuardaDeCota` como ponto único de limite

- **Status:** Aceito
- **Data:** 2026-12-20
- **Relacionados:** `docs/spec-planos-e-cotas.md`, `docs/superpowers/specs/2026-12-20-t2-o4-fundacao-de-plataforma-design.md`, D-11, RN-USR-08, D-04, ADR-07

## Contexto

Hoje todo usuário tem uso ilimitado. Para abrir o app a quem está fora do círculo do autor (T2-O5) e cobrar (T2-O6) é preciso limitar o uso de forma confiável, com limites que o administrador mude sem deploy, sem nunca apagar dado do usuário e sem dar ao administrador acesso a dado financeiro.

## Decisão

1. **Catálogo em banco.** Tabela `plano` (código estável, nome, `limites` em `jsonb`, indicador de plano padrão) e tabela `assinatura` com **exatamente uma linha por usuário** (`UNIQUE (usuario_id)`). O histórico de mudanças fica na auditoria, não em linhas antigas da assinatura.
2. **Planos iniciais:** `FUNDADOR` (sem limite; recebe todas as contas existentes e é o padrão enquanto o cadastro for só por convite), `GRATUITO` e `PESSOAL`. Os valores de cada limite são provisórios e editáveis pelo admin.
3. **Ponto único no servidor.** Todo caso de uso financeiro que cria recurso limitado passa pelo `GuardaDeCota`, na mesma transação, antes de gravar. Cada caso de uso financeiro **declara** o recurso que consome ou que não consome (com motivo); a ausência da declaração quebra um teste de varredura na CI.
4. **Estouro:** `422 COTA_EXCEDIDA` com `detalhes` (`recurso`, `limite`, `uso`). Assinatura `SOMENTE_LEITURA`: `422 CONTA_SOMENTE_LEITURA` para criar e editar recursos financeiros; consulta, exportação e ações de conta (trocar senha, sair, revogar token, excluir a conta) continuam.
5. **Nunca apagar.** Rebaixar de plano abaixo do uso atual não remove nada: o usuário só não cria novos recursos até voltar ao limite.
6. **Uso é contado por consulta**, sem contador materializado, para o uso nunca divergir do dado. Se a consulta ficar cara, medir antes de criar contador.
7. **Administrador** vê plano, status e **contagens** de uso, nunca valores, descrições nem categorias (emenda da RN-USR-08, D-11). Toda mudança de plano, limite, cota extra, cortesia ou status grava autor e motivo na auditoria.

## Alternativas consideradas

- **Limite só na interface:** barra o usuário comum, não barra o token de API nem o agente.
- **Contador materializado por usuário e mês:** consulta rápida, mas diverge do dado em falha ou exclusão e exige reparo.
- **Várias linhas de assinatura com vigência:** dá histórico, mas complica "exatamente uma vigente"; a auditoria já registra o histórico. Reavaliar na T2-O6 se a cobrança pedir.
- **Limites fixos no código:** exige deploy a cada ajuste de preço ou plano.

## Consequências

- Boas: um só lugar decide o limite; o admin ajusta sem deploy; a CI impede um caso de uso novo sem guarda.
- Custos: consulta de contagem em cada criação (medir na onda, O-03); `SOMENTE_LEITURA` precisa de uma lista de exceções mantida; a mudança de `RN-USR-08` amplia o que o administrador enxerga e precisa de teste de que nenhum valor financeiro vaza.
