# Textos legais

**Pendente de revisão jurídica.** Os dois textos são uma base redigida na T2-O6 (item A5) e precisam de revisão profissional antes de abrir o cadastro.

- `termos-de-uso.md` e `politica-de-privacidade.md` são lidos pela API ao iniciar e mostrados em `/termos` e `/privacidade`.
- A versão vigente é a linha `Versão:` de cada arquivo. Mudou o texto? Mude a versão no mesmo commit: todo usuário terá de aceitar de novo (RN-TER-02).
- `{{CONTROLADOR}}` e `{{CONTATO}}` vêm de `TERMOS_CONTROLADOR` e `TERMOS_CONTATO`. Sem as duas variáveis não há termo vigente, ninguém é cobrado do aceite e o cadastro não abre.
- Pontos para a revisão: base legal de cada tratamento, prazo de guarda dos registros de acesso (Marco Civil da Internet, art. 15), transferência internacional (hCaptcha) e idade mínima.
