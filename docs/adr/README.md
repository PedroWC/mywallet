# Decisões de arquitetura (ADR)

Cada arquivo registra **uma** decisão difícil de reverter, com contexto, decisão, alternativas e consequências. Os ADR-01 a ADR-11 são registros retroativos de decisões tomadas no início do projeto; do ADR-12 em diante foram escritos no momento da decisão. O resumo em tabela continua em [`docs/06-arquitetura.md`](../06-arquitetura.md) §12.

| ID | Decisão | Status |
|---|---|---|
| [ADR-01](ADR-01-monolito-modular.md) | Adotar um monólito modular | Aceito |
| [ADR-02](ADR-02-sem-orm-sql-explicito.md) | Repositórios com SQL explícito, sem ORM | Aceito |
| [ADR-03](ADR-03-dinheiro-em-centavos-inteiros.md) | Representar dinheiro em centavos inteiros | Aceito |
| [ADR-04](ADR-04-parcelas-geradas-de-uma-vez.md) | Gerar todas as parcelas no momento da compra | Aceito |
| [ADR-05](ADR-05-pdf-extraido-localmente-ia-opcional.md) | Extrair a fatura localmente; IA só como fallback opcional | Aceito (parcial: IA não implementada) |
| [ADR-06](ADR-06-pdf-descartado-apos-extracao.md) | Descartar o PDF depois da extração | Aceito |
| [ADR-07](ADR-07-admin-sem-acesso-a-dados-financeiros.md) | O administrador não vê dados financeiros | Aceito |
| [ADR-08](ADR-08-pwa-sem-modo-offline.md) | PWA instalável, sem modo offline no MVP | Substituído pelo ADR-14 |
| [ADR-09](ADR-09-access-token-em-memoria-refresh-em-cookie.md) | Access token em memória e refresh token em cookie HttpOnly | Aceito |
| [ADR-10](ADR-10-responsavel-e-cadastro-nao-usuario.md) | Responsável é um cadastro, não um usuário | Aceito |
| [ADR-11](ADR-11-oracle-como-banco.md) | Oracle como banco de dados | Substituído pelo ADR-13 |
| [ADR-12](ADR-12-contrato-openapi-gerado-do-codigo.md) | Gerar o contrato OpenAPI a partir do código | Aceito |
| [ADR-13](ADR-13-postgresql-como-banco.md) | PostgreSQL como banco de dados | Aceito (implementado) |
| [ADR-14](ADR-14-fila-offline-de-lancamentos.md) | Fila offline de lançamentos no aparelho | Aceito |
| [ADR-15](ADR-15-token-de-api-para-agente-externo.md) | Token de API de poder mínimo para um agente externo | Aceito |
| [ADR-16](ADR-16-telemetria-operacional.md) | Telemetria operacional e imagens publicadas | Aceito |
| [ADR-17](ADR-17-layout-de-computador.md) | Layout de computador com trilho lateral a partir de 1024 px | Aceito |
| [ADR-18](ADR-18-planos-assinatura-e-guarda-de-cota.md) | Planos, assinatura e `GuardaDeCota` como ponto único de limite | Aceito |
| [ADR-19](ADR-19-cadastro-publico-controlado.md) | Cadastro público controlado por modo, com CAPTCHA, aceite versionado e contador de taxa em banco | Aceito |
| [ADR-20](ADR-20-cobranca-com-mercado-pago.md) | Cobrança pelo Mercado Pago, com a vigência decidida pelo Extrato | Aceito |
| [ADR-21](ADR-21-papeis-administrativos-por-permissao.md) | Papéis administrativos com permissões fixas no código | Aceito |

## Como registrar uma nova decisão

1. Copie a estrutura de um ADR existente para `docs/adr/ADR-NN-titulo-em-kebab-case.md` (próximo número livre).
2. Preencha contexto, decisão, alternativas, consequências boas e ruins e a evidência no código.
3. Acrescente a linha na tabela acima e em `docs/06-arquitetura.md` §12.
4. Para trocar uma decisão, não edite o ADR antigo: marque o status como `Substituído por ADR-NN` e escreva um novo.
