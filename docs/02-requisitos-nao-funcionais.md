# 02 — Requisitos não funcionais

| ID | Categoria | Requisito | Verificação |
|---|---|---|---|
| RNF-01 | Segurança | Senhas com argon2id (memória ≥ 19 MiB, 2 iterações). Mínimo de 10 caracteres. | Teste unitário do hasher e política na validação |
| RNF-02 | Segurança | Access token JWT de 15 minutos. Refresh token opaco de 30 dias, rotativo, em cookie `HttpOnly; Secure; SameSite=Strict`. Reuso de refresh revoga a família. | Teste de integração |
| RNF-03 | Segurança | Tokens de convite, redefinição e refresh guardados como hash SHA-256. Valor em claro só no link. | Revisão do esquema |
| RNF-04 | Segurança | Limite de taxa: 10 tentativas de login por IP em 15 min; 100 requisições por minuto por usuário. | Teste de carga leve |
| RNF-05 | Segurança | Isolamento por usuário: toda consulta filtra `usuario_id`. Recurso de outro usuário responde 404. | Teste automatizado de isolamento por endpoint |
| RNF-06 | Segurança | HTTPS obrigatório, HSTS, CSP restritiva, `X-Content-Type-Options`, `Referrer-Policy`. | Verificação de cabeçalhos |
| RNF-07 | Segurança | Validação de toda entrada com schema (zod). Consultas SQL só com parâmetros (bind variables). | Revisão de código e lint |
| RNF-08 | Segurança | Upload de PDF limitado a 10 MB, tipo verificado por assinatura (`%PDF`), processado em memória e descartado. PDF e planilha são lidos num processo à parte, com prazo de 10 s, teto de 512 MB e no máximo 2 leituras de cada tipo por vez. | Teste de integração |
| RNF-09 | Segurança | Segredos (JWT, SMTP, API key) só em variáveis de ambiente. Nenhum segredo no repositório. | Varredura no CI |
| RNF-10 | Privacidade | Conformidade com a LGPD: exportação (RF-CFG-02), exclusão (RF-CFG-03) e coleta mínima. | Revisão funcional |
| RNF-11 | Privacidade | Logs sem senha, token, valor de fatura ou conteúdo de PDF. | Revisão de logs |
| RNF-12 | Desempenho | p95 de leitura (lista do mês, resumo) abaixo de 300 ms com 20 mil lançamentos por usuário. | Teste de carga |
| RNF-13 | Desempenho | Extração e casamento de uma fatura de 150 itens em até 10 s (sem LLM). | Teste de integração com fatura sintética |
| RNF-14 | Desempenho | Tela inicial utilizável em até 2 s em 4G (LCP ≤ 2,5 s), bundle inicial ≤ 200 KB gzip. | Lighthouse no CI |
| RNF-15 | Usabilidade | Lançamento rápido em até 4 toques. Alvos de toque ≥ 44 px. Uso com uma mão. | Teste de usabilidade manual |
| RNF-16 | Usabilidade | Mobile first a partir de 360 px. A partir de 1024 px há layout de computador com trilho lateral (ADR-17). | Teste visual e e2e em 390×844 e 1280×800 |
| RNF-17 | Acessibilidade | WCAG 2.2 AA: contraste, foco visível, rótulos, leitor de tela. | Auditoria com axe |
| RNF-18 | Compatibilidade | Safari iOS 16+, Chrome Android 110+, Chrome/Firefox/Edge atuais. PWA instalável. | Matriz de testes |
| RNF-19 | Confiabilidade | Valores monetários nunca em ponto flutuante. Centavos inteiros no domínio, `numeric(14,2)` no banco. | Teste de propriedade em `Money` |
| RNF-20 | Confiabilidade | Operações compostas (parcelamento, geração de fixos, conferência) em transação única. | Teste de rollback |
| RNF-21 | Confiabilidade | `POST` de lançamento aceita `Idempotency-Key` para repetição segura após falha de rede. | Teste de integração |
| RNF-22 | Disponibilidade | Meta de 99% ao mês, melhor esforço. Janela de manutenção avisada. | Monitoramento |
| RNF-23 | Recuperação | Backup lógico diário do PostgreSQL (`pg_dump`), retenção de 30 dias, cópia fora do servidor. RPO ≤ 24 h, RTO ≤ 4 h. Restauração testada a cada trimestre. | Registro do teste |
| RNF-24 | Observabilidade | Logs estruturados JSON (pino) com `request_id`. Endpoint `/health` e `/ready`. Métricas básicas de latência e erro. | Verificação operacional |
| RNF-25 | Manutenibilidade | Clean Architecture com dependências voltadas ao domínio. Cobertura ≥ 80% em domínio e aplicação. | Relatório de cobertura no CI |
| RNF-26 | Manutenibilidade | TypeScript em modo `strict`. Lint e formatação no CI. Migrações SQL versionadas. | CI |
| RNF-27 | Portabilidade | Implantação por Docker Compose. Configuração só por ambiente. | Subida do zero documentada |
| RNF-28 | Internacionalização | Interface em pt-BR, moeda BRL, datas `dd/MM/yyyy`. Textos centralizados para futura tradução. | Revisão |
| RNF-29 | Auditoria | Ações administrativas e eventos de segurança em `auditoria`, retidos por 12 meses. | Teste de integração |
| RNF-30 | Evolução | Parsers de emissor plugáveis sem alterar o núcleo da conferência. | Teste de contrato dos parsers |
| RNF-31 | Observabilidade | Falha do navegador (exceção, promessa rejeitada, erro de renderização, 5xx da API) é relatada ao servidor sem dado financeiro, usuário ou IP; relato grava antes de enviar, nunca lança, tem teto por página e retenção de 30 dias. A tela de falha mostra só texto em pt-BR e o código da ocorrência. | Teste unitário do relator e de integração da rota |
