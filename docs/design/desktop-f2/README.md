# F2 a F5 no computador: três opções sobre a opção B aprovada

Protótipos das fatias seguintes de [`spec-layout-desktop.md`](../../spec-layout-desktop.md), todos no estilo da [opção B](../desktop/opcao-b.html) aprovada (trilho lateral e painel de detalhe, ADR-17). A partir de 1024 px eles cobrem:

- **(I)** F2 da 9a, com Mês e Lançamentos em colunas e painel de detalhe, e F3/F4 da 9b, com edição direta na lista.
- **(II)** F5 da 9c: o painel operacional do administrador.

Abaixo de 1024 px nada muda: barra inferior, lista do celular, e a linha abre a folha com o formulário.

O Mês é igual nas três opções, porque é a F2 da opção B: o dia do calendário e a categoria são clicáveis e abrem os lançamentos no painel. O que muda entre as opções é o que acontece quando você abre um lançamento a partir dali.

Cada arquivo abre direto no navegador, sem build. O botão "Controles do protótipo" no canto inferior direito alterna:

- os estados com dados, carregando, vazio e erro;
- o perfil, entre usuário e administrador;
- o tema, entre claro, escuro e o do sistema;
- duas falhas de gravação: "próxima gravação falha (5xx)" e "sem conexão";
- o estado do backup: em dia, atrasado, falhou e indisponível.

Os mesmos ajustes funcionam pela URL, por exemplo `opcao-b.html?tema=escuro&estado=vazio#admin` ou `opcao-c.html?visao=tabela#lancamentos`.

Dados para testar as regras:

- Posto Shell e Drogasil estão em fatura fechada.
- Geladeira e Pneus são parcelas.
- Aluguel, Conta de luz e Academia são fixos.
- Renner é item de fatura.

## O que vale para as três

- **Edição na célula:** cada célula salva sozinha pela rota de edição que já existe (`PATCH /lancamentos/:id`), sem API nova.
  - `Enter` salva e `Esc` cancela sem enviar nada (CA-04, CA-05).
  - Um valor inválido mantém o campo aberto, com a mensagem ligada a ele por `aria-describedby`. As outras células continuam salvas (CA-06).
  - Uma falha do servidor (5xx ou sem rede) deixa a mensagem presa na célula. Ao reabrir, o valor tentado volta.
- **Fatura fechada:** a edição é recusada com a mesma mensagem de hoje, "Fatura fechada. Reabra para editar este lançamento." (CA-07).
- **Q-4:** em parcelas, fixos e itens de fatura, valor, data e meio só mudam no formulário completo. Descrição, categoria e responsável podem ser editados na célula (ver pendências).
- **Teclado:** a lista segue o padrão ARIA *grid*, com uma só parada de `Tab` na grade (CA-09).
  - As setas, `Home`/`End` e `PageUp`/`PageDown` movem a seleção.
  - `Enter`, `F2` ou começar a digitar abre a edição; `Tab` salva e vai à próxima célula editável.
  - O foco sempre aparece: contorno de 2 px em `marca`.
  - As linhas têm 48 px ou mais.
- **Resumo:** no computador, o resumo da lista mostra o total do filtro e quanto "ainda pode gastar". Esse número muda na hora depois de cada gravação (prova do CA-04).
- **Painel do administrador:** só agregados dos últimos 30 dias.
  - Mostra usuários ativos e total, importações, erros do cliente agrupados, 5xx, latência p95 por rota com a meta da RNF-12, consultas lentas (O-03) e o estado do backup.
  - O backup aparece com a "cópia externa desligada: risco aceito" de `docs/operacao.md`.
  - Nenhum valor, descrição, estabelecimento, nome de responsável ou pessoa que teve o erro aparece (D-04, CA-10, CA-12).
  - O perfil usuário não vê o item "Admin" e, pela URL, recebe a tela de acesso restrito (CA-03, CA-11).

## (I) Mês, Lançamentos e edição

### A. Planilha com painel de leitura ([opcao-a.html](opcao-a.html))

Lançamentos vira uma tabela agrupada por dia, com as colunas Data, Descrição, Categoria, Meio, Responsável, Valor, Situação e ações.

- **Edição:** toda célula simples se edita no lugar. O primeiro clique seleciona; o segundo clique, o duplo clique ou `Enter` editam.
- **Painel:** o botão "Detalhe ao lado" liga um painel **só de leitura**. Ele acompanha a linha ativa e mostra o histórico "Alterações nesta sessão", além de "Formulário completo", "Duplicar" e "Excluir".
- **Painel e colunas:** com o painel aberto, a tabela recolhe colunas pela largura. Abaixo de 760 px saem Responsável e Situação; abaixo de 560 px, Meio e Data.

Prós e contras:

- **Pró:** existe um só jeito de editar cada campo simples (na célula), então painel e célula não competem. É a que segue a 9b ao pé da letra: F3 e F4 inteiras.
- **Pró:** é a mais rápida para corrigir muitos lançamentos seguidos, com `Enter`, valor, `Enter` e `↓`.
- **Contra:** é a que mais se afasta da B aprovada, porque a lista por dia vira tabela e o painel deixa de ser o lugar da edição. É também a de maior esforço: seis editores de célula e o recolhimento de colunas.
- **Contra:** com o painel ligado, algumas colunas somem. Para editar Responsável nesse momento, é preciso desligar o painel ou usar o formulário completo.

### B. Painel edita, linha corrige ([opcao-b.html](opcao-b.html))

Mantém a lista por dia da opção B.

- **Painel:** é o **formulário completo** da linha ativa, sem o passo "Editar". A partir de 1280 px ele acompanha `↑` e `↓`; entre 1024 e 1279 px abre no clique ou pelo botão de formulário da linha.
- **Edição na linha:** a linha só corrige **descrição e valor** no lugar (exatamente a F3).
- **Sincronia:** se você corrige o valor na linha com o formulário aberto, o campo do formulário acompanha, desde que não tenha sido mexido.
- **Alterações não salvas:** trocar de linha com alterações pendentes pergunta antes, com "Salvar e continuar", "Descartar alterações" e "Continuar editando". Nada é descartado em silêncio.
- **Q-4:** num valor de parcela, `Enter` leva direto ao campo Valor do painel.

Prós e contras:

- **Pró:** é a mais fiel à B aprovada e a de menor esforço. O painel reaproveita o `FormLancamento`, que já trata fatura fechada, Q-4 e validações. A F2 sai quase de graça e a F3 é só valor e descrição.
- **Pró:** a cada momento há um só formulário completo à vista. Os campos raros (tipo, data, meio) continuam no lugar onde já são validados hoje.
- **Contra:** a F4, como está na spec (categoria, meio, responsável e data na célula), deixa de existir. Mudar a categoria de muitos lançamentos passa pelo painel (clique, campo, Salvar) ou pela edição em lote. **Exige ajustar a spec e o critério CA-09 se for a escolhida.**
- **Contra:** são dois lugares que editam a descrição e o valor (linha e painel). A sincronia e o aviso de alterações não salvas resolvem isso, mas são mais um estado para testar.

### C. Lista para ler, tabela para editar ([opcao-c.html](opcao-c.html))

O seletor "Lista | Tabela" fica no cabeçalho.

- **Lista:** é a opção B aprovada, sem mudança. O detalhe aparece no painel, e "Editar" abre o formulário no painel.
- **Tabela:** é uma tabela plana, larga e **sem painel**. Um clique já edita a célula.
- **Desfazer:** cada gravação entra numa pilha que pode ser desfeita pela barra "Valor de Uber salvo: R$ 23,90 → R$ 9,00 · Desfazer" ou com `Ctrl`+`Z`.

Prós e contras:

- **Pró:** a pessoa escolhe o modo pela tarefa: conferir o mês ou corrigir em série. A lista continua sendo a opção B aprovada, e a tabela cumpre a F3 e a F4 inteiras sem disputar espaço com o painel.
- **Pró:** o "desfazer" reduz o custo de um clique que já edita (heurística de controle e liberdade do usuário).
- **Contra:** é o maior volume de código e de teste: duas visões, a preferência de visão e a pilha de desfazer. Também introduz um conceito novo de "modo" para aprender.
- **Contra:** o desfazer é um novo `PATCH` com o valor anterior. Se outro aparelho gravou no meio, quem gravar por último vence.

## (II) Painel operacional do administrador

| | A. Blocos e detalhe no painel | B. Diagnóstico | C. Linha do tempo e abas |
|---|---|---|---|
| Forma | Seis indicadores no topo e uma grade de blocos (erros, 5xx por dia, importações por dia, latência por rota, consultas lentas, backup, usuários). O clique num erro abre o detalhe no painel lateral: barras por dia, origem, versão, navegadores, `request_id`, pilha. | Um número manda: "**4** pontos pedem atenção". Abaixo vem a lista dos sete pontos, ordenada da falha para o que está em dia, e cada ponto abre o próprio detalhe. | Uma faixa de números e os 30 dias como no calendário do Mês (× com incidente). Escolher um dia filtra as abas Erros do cliente, Desempenho, Uso e Backup. |
| Pró | Tudo visível de uma vez. O painel lateral repete o padrão aprovado. | Responde em 2 segundos "está tudo bem?", segue o princípio 1 do `docs/10` e dá menos para construir, porque os detalhes só renderizam ao abrir. | Liga causa e data: o 09/12, dia do deploy, mostra 28 respostas 5xx e 6 `ChunkLoadError` juntos. Reaproveita o calendário. |
| Contra | É a mais densa de ler, e nada diz por onde começar. | Esconde números atrás de cliques. As regras de "atenção" precisam ser decididas e testadas. | A latência e o backup não têm série por dia, então o filtro só vale para parte das abas. Tem mais estado de interface. |

## Recomendação

**Lançamentos: B agora, com caminho para a C.** A B entrega a F2 e a F3 com o menor esforço e o menor risco, fiel à opção aprovada, e reaproveita o `FormLancamento`. Se, depois de usar, você ainda abrir muitos lançamentos um a um para mudar categoria ou responsável, a F4 vira a visão "Tabela" da C. Ela é um acréscimo à lista, sem retrabalho. A A só compensa se a edição em série for o uso principal desde já.

**Admin: B (diagnóstico).** Para um app pequeno, a pergunta é "preciso agir?", e a B responde isso primeiro. O detalhe de erro no painel lateral da A pode entrar dentro do ponto "Erros do cliente" se a tabela não bastar.

## Tokens novos (só de layout, nenhuma cor)

| Token | Valor | Uso |
|---|---|---|
| `--linha-grade` | 48 px | Altura mínima da linha da tabela editável (alvo ≥ 44 px) |
| `--lanc-max` | 1180 px | Largura máxima de Lançamentos em tabela (A e C) |

Os demais tokens são os de `docs/10-design-system.md` e os de layout da opção B (`--trilho-b`, `--painel-b`, `--pagina-x`). A única sombra continua sendo a da barra inferior.

## Verificação feita

- **axe (WCAG 2.2 AA):** sem violações nas três opções. Foram verificadas as telas Mês, Lançamentos e Admin, nos dois temas, nos quatro estados, em 1280, 1024 e 390 px, sem rolagem horizontal e sem erro de página.
- **Fluxos com Playwright em cada opção:** salvar e atualizar o resumo, `Esc`, valor inválido, fatura fechada, falha 5xx com nova tentativa, sem conexão, digitar para editar, `Tab` e setas. Na B, também a troca de linha com o formulário sujo.

## Pendências

- [A CONFIRMAR] **Q-4 fino:** em parcela, fixo e item de fatura, descrição, categoria e responsável podem ser editados na célula? (Os protótipos supõem que sim; só valor, data e meio exigem o formulário.)
- [A CONFIRMAR] **Linha que deixa de casar com o filtro:** depois de editar (por exemplo, trocar a categoria com o filtro "Mercado"), os protótipos mantêm a linha à vista até a próxima atualização, para ela não sumir sob o cursor.
- [A CONFIRMAR] **Fonte das métricas de 5xx, p95 e consultas lentas:** hoje O-02 e O-03 só escrevem no log (pino). O painel precisa de agregação persistida, por exemplo uma tabela diária por rota (migração nova, F5 "possível migração"), ou de leitura do log.
- [A CONFIRMAR] **Estado do backup:** os marcadores ficam no volume do serviço de backup. A API precisa montar esse volume só para leitura, ou o `backup.sh` passa a registrar a execução no banco.
- [A CONFIRMAR] **"Usuário ativo":** login nos últimos 30 dias (`ultimo_login_em`)? Sessão renovada por *refresh token* não conta como login e pode subcontar.
- [A CONFIRMAR] **Mensagem de erro do cliente:** uma exceção pode carregar texto da tela, por exemplo o nome de um estabelecimento. É preciso sanitizar no envio (M-14) antes de mostrar ao administrador (D-04).
- [A CONFIRMAR] **Importações:** a tabela `importacao` só tem planilha (XLSX). As faturas em PDF contam pela criação de `fatura`?
- [A CONFIRMAR] **Visão Lista/Tabela (C):** a preferência fica no aparelho (`localStorage`) ou no servidor (`parametro_usuario`)?
- **Seleção em lote:** a seleção em lote (RF-LAN-11) continua no app, mas não foi desenhada na tabela (coluna de caixas). Fica para a F4.
- **Bundle:** a grade editável e o painel do administrador entram por *lazy loading* para manter o bundle inicial ≤ 200 KB gzip (RNF-14, CA-13).
- **Fontes:** as fontes vêm do Google Fonts só no protótipo.
- **Origem dos arquivos:** os três HTML foram gerados de uma base comum; daqui em diante, edite cada arquivo diretamente.


## Escolha do autor (2026-12-18)

- **Lançamentos e edição:** opção **A** (planilha por dia, edição no lugar; é a 9b inteira e depende do C-03 `ConfirmarAcao`).
- **Painel do admin:** o autor gostou das três e não escolheu uma. Proposta de combinação em aberto: indicadores e blocos da A, número de "pontos de atenção" no topo da B e filtro por dia da C.
