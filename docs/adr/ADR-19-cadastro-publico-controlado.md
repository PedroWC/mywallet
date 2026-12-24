# ADR-19: Cadastro público controlado por modo, com CAPTCHA, aceite versionado e contador de taxa em banco

- **Status:** Aceito
- **Data:** 2026-12-20
- **Relacionados:** `docs/superpowers/specs/2026-12-20-t2-o6-abertura-controlada-design.md`, D-12, RN-ABE-01..06, RN-TER-01..02, RN-USR-01, RN-USR-05, ADR-18, ADR-15

## Contexto

Hoje a conta só nasce de convite (RN-USR-01). Abrir o app a quem está fora do círculo do autor traz três riscos: cadastro automatizado, conta com e-mail de terceiro e uso sem termos aceitos (LGPD). Além disso, o limite de taxa atual vive em memória, por processo, e se perde a cada deploy.

## Decisão

1. **Modo de cadastro em banco** (`configuracao_cadastro`): `FECHADO` (padrão), `LISTA_DE_ESPERA` e `ABERTO`, editável pelo admin sem deploy. Teto global de usuários: atingido, o modo efetivo vira lista de espera.
2. **A conta só nasce depois de confirmar o e-mail.** O pedido grava um cadastro pendente (hash do token, validade de 24 h, uso único); a confirmação recebe nome e senha e cria usuário e assinatura padrão na mesma transação (senha no pedido deixaria um terceiro conhecer a senha da conta de quem confirmou). A resposta do pedido é idêntica para e-mail novo e já cadastrado.
3. **hCaptcha**, verificado no servidor, falha fechada: sem chave ou com o provedor fora do ar, o cadastro recusa. Lista local de domínios descartáveis e limite por IP, domínio e e-mail, com teto próprio para provedores públicos.
4. **Aceite de termos e de privacidade por versão**, guardando só tipo, versão e data. Nova versão exige reaceite; nesta onda o servidor sinaliza (`aceiteNecessario`) e a interface bloqueia, sem recusar chamadas de API (risco aceito, reavaliar com a cobrança).
5. **Contador de limite de taxa em PostgreSQL** (tabela `limite_de_taxa`, janela fixa), atrás da mesma interface do limitador em memória, para valer com mais de uma instância e sobreviver a deploy.
6. **D-12:** a API recusa mudar para `ABERTO` sem chave do hCaptcha, SMTP configurado, versão de termos vigente e plano padrão com limites; a mesma checagem vale no modo efetivo.

## Alternativas consideradas

- **Criar a conta já no pedido e marcar como não verificada:** deixa conta com e-mail alheio e permite bloquear o e-mail de outra pessoa.
- **Turnstile ou reCAPTCHA:** o autor escolheu hCaptcha.
- **Redis para o contador:** mais rápido, mas um serviço novo para operar; o volume do beta não pede.
- **Sem lista de espera (só aberto ou fechado):** não protege contra pico de cadastro nem permite abrir aos poucos.

## Consequências

- Boas: abertura gradual e reversível sem deploy; a regra "nunca abrir sem proteção" vira código; sem enumeração de contas.
- Custos: dependência de um serviço externo (hCaptcha) no cadastro, com CSP ampliada para `hcaptcha.com`; mais uma tabela quente (`limite_de_taxa`) a expurgar; reaceite só sinalizado no servidor.
- Riscos aceitos: texto jurídico é uma base pendente de revisão profissional; contador em banco é mais lento que memória (na carga leve de 2026-12-24, leitura com p95 de 74 ms e 10 chamadas simultâneas, meta de 300 ms).
- Riscos aceitos na revisão de 2026-12-24: (a) o teto por domínio permite bloquear por uma hora os cadastros de um domínio alheio com 3 pedidos e CAPTCHA resolvido (decisão do autor); (b) a liberação da lista devolve o link do convite ao admin, como no convite comum; (c) a CSP do hCaptcha vale para o app inteiro, que é um documento só; (d) `rsync` e `ssh` são instalados na hora da cópia. O limite por IP não agrupa IPv6 por /64: a corrigir antes de abrir.
- Caminho de volta: modo `FECHADO` (default) desliga tudo sem deploy; a migração 012 tem reversão no cabeçalho.
