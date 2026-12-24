# 05 — Histórias de usuário

Formato: **Como** … **quero** … **para** …, com critérios de aceitação em Dado/Quando/Então.
Estimativa em pontos (Fibonacci: 1, 2, 3, 5, 8, 13). Fase conforme o [plano de entrega](11-plano-de-entrega.md).

## Definição de pronto (vale para todas)

- Critérios de aceitação cobertos por testes automatizados (unidade, integração ou ponta a ponta).
- Isolamento por usuário testado nos endpoints novos (RNF-05).
- Textos em pt-BR, estados vazio, carregando e erro implementados.
- Acessibilidade verificada (foco, rótulos, contraste).
- Migração SQL versionada e documentação atualizada.

---

# Épico 1 — Acesso

### HU-01 — Entrar no app
**Como** usuário, **quero** entrar com e-mail e senha **para** acessar minhas finanças com segurança.
Fase 1 · 3 pontos · RF-AUT-01 a 04 · UC-01

1. **Dado** uma conta ativa, **quando** informo e-mail e senha corretos, **então** abro a tela inicial e a sessão se mantém por 30 dias de uso.
2. **Dado** senha incorreta, **quando** tento entrar, **então** vejo a mensagem "E-mail ou senha inválidos", sem indicar qual dos dois falhou.
3. **Dado** 3 falhas seguidas do mesmo e-mail no mesmo IP, **quando** erro a quarta vez, **então** o login responde com espera de 1 s, depois 2, 4, 8… (teto de 15 min) e a tela mostra o tempo restante (RN-USR-14); a conta não é bloqueada.
4. **Dado** conta bloqueada pelo administrador, **quando** tento entrar, **então** vejo "Acesso suspenso. Fale com o administrador."
5. **Dado** access token expirado, **quando** abro qualquer tela, **então** o app renova a sessão sem pedir login.

### HU-02 — Recuperar e trocar a senha
**Como** usuário, **quero** redefinir minha senha **para** voltar ao app se eu a esquecer.
Fase 1 · 3 pontos · RF-AUT-05, 06

1. **Dado** um e-mail cadastrado, **quando** peço a redefinição, **então** recebo um link de uso único válido por 1 hora e a tela mostra a mesma mensagem para e-mail cadastrado ou não.
2. **Dado** um link válido, **quando** defino a nova senha dentro da política, **então** todas as sessões anteriores são revogadas.
3. **Dado** um link usado ou expirado, **quando** o abro, **então** vejo a explicação e a opção de pedir outro.
4. **Dado** sessão ativa, **quando** informo a senha atual e a nova, **então** a troca é aplicada e as outras sessões são encerradas.

### HU-03 — Convidar um usuário
**Como** administrador, **quero** convidar pessoas por e-mail **para** controlar quem tem acesso.
Fase 1 · 5 pontos · RF-USR-01, 03 · UC-02

1. **Dado** um e-mail novo, **quando** crio o convite com papel e validade, **então** ele aparece como "Pendente" com a data de expiração.
2. **Dado** SMTP configurado, **quando** crio o convite, **então** o convidado recebe o e-mail com o link.
3. **Dado** SMTP ausente ou com falha, **quando** crio o convite, **então** a tela mostra o link para eu copiar.
4. **Dado** e-mail já cadastrado, **quando** tento convidar, **então** o sistema recusa com mensagem clara.
5. **Dado** convite pendente, **quando** o revogo, **então** o link deixa de funcionar de imediato.
6. **Dado** convite expirado, **quando** o reemito, **então** um novo link é criado e o anterior fica inválido.

### HU-04 — Aceitar um convite
**Como** convidado, **quero** criar minha conta pelo link **para** começar a usar o app.
Fase 1 · 3 pontos · RF-USR-02 · UC-03

1. **Dado** link válido, **quando** abro, **então** vejo meu e-mail (não editável) e os campos nome e senha.
2. **Dado** nome e senha válidos, **quando** envio, **então** a conta é criada, o convite fica "Aceito" e entro autenticado.
3. **Dado** conta recém-criada, **quando** abro os cadastros, **então** existem o titular com meu nome, "Conta própria (Pix/débito)" e categorias sugeridas.
4. **Dado** link inválido, expirado, usado ou revogado, **quando** abro, **então** vejo a explicação e nenhum formulário.

### HU-05 — Bloquear e gerenciar usuários
**Como** administrador, **quero** bloquear, desbloquear e excluir usuários **para** retirar acesso quando necessário.
Fase 1 · 5 pontos · RF-USR-04, 05, 06, 08, 09 · UC-04

1. **Dado** a lista de usuários, **quando** bloqueio um usuário, **então** as sessões dele são revogadas e ele não consegue entrar.
2. **Dado** um usuário bloqueado, **quando** o desbloqueio, **então** ele volta a entrar com a mesma senha.
3. **Dado** que sou o único administrador ativo, **quando** tento me bloquear, rebaixar ou excluir, **então** o sistema recusa.
4. **Dado** a tela de um usuário, **quando** a abro, **então** vejo apenas nome, e-mail, papel, status e último acesso, sem nenhum dado financeiro.
5. **Dado** uma ação administrativa, **quando** ela termina, **então** aparece na auditoria com ator, alvo, data e IP.
6. **Dado** a ação "Excluir", **quando** confirmo digitando o e-mail do usuário, **então** todos os dados dele são removidos de forma definitiva.
7. **Dado** que sou suporte ou financeiro, **quando** abro a Administração, **então** vejo só o que meu papel permite, e não ajo sobre contas administrativas (T2-O8, RN-PAP).

---

# Épico 2 — Cadastros

### HU-06 — Cadastrar meios de pagamento
**Como** usuário, **quero** cadastrar crédito C6, crédito PicPay, Pix, débito e dinheiro **para** saber por onde o dinheiro passou.
Fase 2 · 3 pontos · RF-CAD-01, 04

1. **Dado** o cadastro, **quando** crio um meio do tipo crédito, **então** o app exige dia de fechamento e dia de vencimento.
2. **Dado** um crédito, **quando** escolho o emissor (C6, PicPay, Mercado Pago ou genérico), **então** o app usa o parser correspondente na fatura.
3. **Dado** um meio com lançamentos, **quando** tento excluir, **então** o app oferece "Inativar".
4. **Dado** um meio inativo, **quando** crio um lançamento, **então** ele não aparece no seletor, e os históricos continuam exibindo-o.

### HU-07 — Cadastrar responsáveis
**Como** usuário, **quero** cadastrar Ana, Pai e Mãe como responsáveis **para** separar de quem é cada gasto sem dar acesso a eles.
Fase 2 · 2 pontos · RF-CAD-02

1. **Dado** o cadastro, **quando** crio um responsável com nome único, **então** ele aparece nos seletores.
2. **Dado** o titular, **quando** tento excluir ou inativar, **então** o app não permite.
3. **Dado** um responsável com lançamentos, **quando** tento excluir, **então** o app oferece "Inativar".

### HU-08 — Organizar categorias
**Como** usuário, **quero** criar categorias livres **para** entender para onde vai o dinheiro.
Fase 2 · 2 pontos · RF-CAD-03, 05

1. **Dado** o cadastro, **quando** crio a categoria "Moto", **então** posso usá-la em lançamentos.
2. **Dado** o modo 50/30/20 desligado, **quando** edito uma categoria, **então** não vejo o campo de grupo.
3. **Dado** o modo ligado, **quando** edito uma categoria, **então** posso escolher Necessidades, Desejos, Poupança/Dívidas ou nenhum.

---

# Épico 3 — Lançamentos

### HU-09 — Lançar um gasto em segundos
**Como** usuário, **quero** registrar um gasto com poucos toques **para** não deixar nada sem registro.
Fase 2 · 8 pontos · RF-LAN-01, 02, 08, 12 · UC-06

1. **Dado** a barra inferior, **quando** toco "+", **então** abre a folha de lançamento com o campo de valor em foco e teclado numérico.
2. **Dado** valor e estabelecimento preenchidos, **quando** toco "Salvar", **então** o lançamento é gravado com data de hoje, último meio usado e titular, e volto à tela anterior com aviso de sucesso.
3. **Dado** um meio de crédito com fechamento no dia 10, **quando** lanço uma compra no dia 12, **então** a competência é o mês seguinte e a folha mostra "Fatura de MM/AAAA".
4. **Dado** a folha aberta, **quando** altero o mês da competência, **então** o lançamento fica marcado como competência manual.
5. **Dado** o tipo receita, estorno ou aporte, **quando** salvo, **então** o valor é gravado positivo e o efeito segue o tipo.
6. **Dado** falha de rede, **quando** toco "Salvar" de novo, **então** não surge lançamento duplicado.
7. **Dado** valor vazio ou zero, **quando** toco "Salvar", **então** vejo o erro no campo e nada é gravado.

### HU-10 — Sugestão e alerta de duplicidade
**Como** usuário, **quero** que o app sugira categoria, meio e responsável **para** lançar mais rápido, e me avise de repetições **para** evitar lançar duas vezes.
Fase 2 · 5 pontos · RF-LAN-05, 06, 07

1. **Dado** que já lancei "Comper" com categoria "Mercado", **quando** digito "comp", **então** o app autocompleta o estabelecimento e pré-preenche categoria, meio e responsável do último uso.
2. **Dado** um lançamento igual em data, valor e estabelecimento, **quando** salvo, **então** o app mostra o lançamento parecido e pergunta "Salvar mesmo assim?".
3. **Dado** que confirmo "Salvar mesmo assim", **quando** o app grava, **então** não repete o alerta para esse par.

### HU-11 — Editar e excluir lançamentos
**Como** usuário, **quero** corrigir ou apagar um lançamento **para** manter os dados certos.
Fase 2 · 3 pontos · RF-LAN-03 · RN-LAN-08, 09, 13 a 18

1. **Dado** um lançamento, **quando** altero valor, data ou categoria, **então** os totais do mês se atualizam.
2. **Dado** um lançamento conferido, **quando** altero valor, data ou meio, **então** o app pede confirmação e informa que o vínculo com a fatura será desfeito.
3. **Dado** um lançamento de fatura fechada, **quando** tento alterar valor, data ou meio, **então** o app informa que é preciso reabrir a fatura.
4. **Dado** a exclusão, **quando** confirmo, **então** o lançamento some e o resumo do mês se atualiza.
5. **Dado** um lançamento recém-excluído, **quando** toco em "Desfazer" no aviso "Excluído.", **então** ele volta como era (não conferido) e o mês se atualiza; se não der mais para voltar, o app explica.

### HU-12 — Consultar e filtrar lançamentos
**Como** usuário, **quero** filtrar a lista **para** achar qualquer gasto.
Fase 2 · 5 pontos · RF-LAN-09, 14

1. **Dado** a lista do mês, **quando** filtro por meio, responsável, categoria, tipo ou texto, **então** vejo só os lançamentos correspondentes e o total do filtro.
2. **Dado** a lista, **quando** filtro por "sem categoria", **então** vejo os pendentes de classificação.
3. **Dado** mais de 100 itens, **quando** rolo, **então** a lista carrega por páginas sem travar.
4. **Dado** um item, **quando** deslizo para o lado, **então** vejo as ações editar e excluir.

---

# Épico 4 — Fixos e parcelas

### HU-13 — Cadastrar fixos
**Como** usuário, **quero** cadastrar água, internet e assinaturas como fixos **para** não recopiá-los todo mês.
Fase 3 · 5 pontos · RF-REC-01, 04

1. **Dado** o cadastro de fixos, **quando** crio "Internet" com valor, dia, meio, responsável e categoria, **então** ele fica ativo a partir da competência escolhida.
2. **Dado** um fixo, **quando** o pauso, **então** os meses seguintes não o geram e o histórico fica intacto.
3. **Dado** um fixo, **quando** o encerro numa competência, **então** ele não gera lançamentos depois dela.
4. **Dado** um fixo de valor variável, **quando** o marco como "valor varia", **então** cada geração sinaliza "a confirmar".

### HU-14 — Gerar os fixos do mês
**Como** usuário, **quero** gerar todos os fixos de uma vez **para** abrir o mês pronto.
Fase 3 · 5 pontos · RF-REC-02, 03 · UC-07

1. **Dado** um mês sem fixos gerados, **quando** abro a tela inicial, **então** vejo o aviso com o botão "Gerar fixos".
2. **Dado** o botão, **quando** confirmo, **então** o app cria um lançamento por fixo ativo e o resumo se atualiza.
3. **Dado** fixos já gerados, **quando** gero de novo, **então** nada é duplicado.
4. **Dado** um fixo de valor variável, **quando** gero, **então** o lançamento nasce com o valor anterior e a marca "a confirmar".
5. **Dado** o dia 31 num mês de 30 dias, **quando** gero, **então** o lançamento usa o dia 30.

### HU-15 — Registrar compra parcelada
**Como** usuário, **quero** informar uma compra parcelada uma única vez **para** ver as parcelas em todos os meses.
Fase 3 · 5 pontos · RF-PAR-01 a 04 · UC-08

1. **Dado** valor da parcela 112,47, 4 parcelas e compra em 25/06, **quando** confirmo, **então** o app cria 4 lançamentos "n/4" em competências consecutivas e mostra a prévia antes de gravar.
2. **Dado** o parcelamento, **quando** abro um mês futuro, **então** vejo a parcela correspondente.
3. **Dado** um parcelamento, **quando** o cancelo, **então** as parcelas futuras não conferidas são removidas e as demais permanecem.
4. **Dado** a edição do valor, **quando** salvo, **então** só as parcelas futuras não conferidas mudam.

---

# Épico 5 — Visão do mês

### HU-16 — Ver o resumo do mês
**Como** usuário, **quero** um resumo do mês **para** saber como estou.
Fase 3 · 8 pontos · RF-MES-01 a 06 · UC-09

1. **Dado** a tela inicial, **quando** abro, **então** vejo receitas, despesas, saldo, gasto por dia e projeção do mês.
2. **Dado** o resumo, **quando** toco em um meio de pagamento, **então** vejo a lista filtrada e o total (fatura prevista).
3. **Dado** o resumo, **quando** toco em um responsável, **então** vejo os gastos dele no mês.
4. **Dado** gastos de responsáveis não titulares, **quando** calculo o saldo, **então** eles ficam fora (padrão) e aparecem na seção "A receber".
5. **Dado** os botões de mês, **quando** navego para um mês passado, **então** o resumo usa os totais reais e oculta a projeção.

### HU-17 — Usar o 50/30/20 só se eu quiser
**Como** usuário, **quero** ligar ou desligar o modo 50/30/20 **para** usar o método quando fizer sentido.
Fase 3 · 5 pontos · RF-ORC-01 a 05 · UC-15

1. **Dado** o modo desligado, **quando** uso o app, **então** nenhuma tela exibe grupos, barras ou termos do 50/30/20.
2. **Dado** o modo ligado, **quando** abro o mês, **então** vejo uma barra por grupo com consumo sobre o limite de cada um (percentual × receitas do mês).
3. **Dado** consumo entre 80% e 100% do limite, **quando** vejo a barra, **então** ela indica atenção; acima de 100%, indica excedido.
4. **Dado** despesas sem grupo, **quando** o modo está ligado, **então** elas aparecem em "Não classificado", fora dos limites.
5. **Dado** percentuais que não somam 100, **quando** tento salvar, **então** o app recusa.
6. **Dado** que desligo o modo, **quando** o religo depois, **então** os grupos das categorias continuam como estavam.

---

# Épico 6 — Fatura e conferência

### HU-18 — Importar o PDF da fatura
**Como** usuário, **quero** enviar o PDF da fatura **para** o app ler os itens por mim.
Fase 4 · 13 pontos · RF-FAT-01 a 05, 12 · UC-10

1. **Dado** o envio, **quando** escolho meio, competência e um PDF válido, **então** o app extrai os itens e abre a conferência.
2. **Dado** um PDF já importado, **quando** o envio de novo, **então** o app avisa e não cria outra fatura.
3. **Dado** um PDF com senha, **quando** o envio, **então** o app pede a senha e a usa só na leitura.
4. **Dado** que a soma dos itens difere do total do PDF, **quando** a extração termina, **então** o app abre a conferência com alerta e mostra a diferença.
5. **Dado** layout não reconhecido, **quando** o fallback com LLM está desligado, **então** o app informa que não leu o arquivo e não envia nada a terceiros.
6. **Dado** o fim da extração, **quando** a conferência abre, **então** o arquivo PDF não fica armazenado.

### HU-19 — Ver o resultado da conferência
**Como** usuário, **quero** ver o que bateu e o que não bateu **para** achar erros de valor ou data.
Fase 4 · 13 pontos · RF-FAT-06, 07, 09, 10, 14 · RN-FAT-04 a 13

1. **Dado** um item com valor igual a um lançamento e data a até 2 dias, **quando** o app casa, **então** o item aparece "Conferido" e o lançamento fica conferido.
2. **Dado** valor igual e data a 6 dias, **quando** o app casa, **então** o item aparece "Provável" com o candidato.
3. **Dado** data próxima, descrição parecida e valor diferente, **quando** o app casa, **então** o item aparece "Divergente" com a diferença em reais.
4. **Dado** item sem candidato, **quando** o app casa, **então** ele aparece "Só na fatura".
5. **Dado** item "gta6 03/04", **quando** o app casa, **então** ele vincula à parcela 3 do parcelamento, sem considerar a data original da compra.
6. **Dado** linhas de pagamento de fatura e saldo anterior, **quando** o app extrai, **então** elas ficam ignoradas de forma automática.
7. **Dado** a conferência aberta, **quando** olho o topo, **então** vejo total da fatura, total lançado, diferença e contagem por status.
8. **Dado** duas linhas iguais em data, descrição e valor, **quando** o app casa, **então** a segunda aparece "Duplicado".

### HU-20 — Resolver cada item
**Como** usuário, **quero** agir sobre cada item **para** deixar a fatura batendo.
Fase 4 · 8 pontos · RF-FAT-08, 13 · UC-11

1. **Dado** item "Provável", **quando** toco "Confirmar", **então** ele vira "Conferido".
2. **Dado** item "Só na fatura", **quando** toco "Criar lançamento", **então** a folha abre preenchida com data, descrição e valor do item, e ao salvar o item fica "Conferido".
3. **Dado** item "Divergente", **quando** toco "Ajustar lançamento", **então** o lançamento recebe o valor ou a data da fatura e o item fica "Conferido".
4. **Dado** item sem relevância, **quando** toco "Ignorar", **então** ele sai da contagem de pendências, com possibilidade de desfazer.
5. **Dado** item sem candidato certo, **quando** escolho outro lançamento da lista, **então** o vínculo é gravado, exceto se o lançamento já estiver vinculado.
6. **Dado** item "Duplicado", **quando** escolho "Compra repetida válida" ou "Cobrança duplicada", **então** o app cria o lançamento ou ignora com anotação.
7. **Dado** qualquer ação, **quando** ela termina, **então** o resumo do topo se recalcula.

### HU-21 — Ver o que não apareceu na fatura
**Como** usuário, **quero** ver lançamentos meus sem item na fatura **para** descobrir erros de digitação ou compras da próxima fatura.
Fase 4 · 3 pontos · RF-FAT-10 · RN-FAT-12

1. **Dado** a fatura em conferência, **quando** abro "Não apareceu na fatura", **então** vejo os lançamentos do cartão na competência sem vínculo.
2. **Dado** um desses lançamentos, **quando** toco "Mover para a próxima fatura", **então** a competência vira o mês seguinte (manual).
3. **Dado** um lançamento errado, **quando** o edito ou excluo dali, **então** a lista se atualiza.

### HU-22 — Fechar e reabrir a fatura
**Como** usuário, **quero** fechar a fatura conferida **para** travar os dados do mês.
Fase 4 · 5 pontos · RF-FAT-11 · UC-12

1. **Dado** zero pendências e diferença zero, **quando** toco "Fechar fatura", **então** o status vira "Fechada" e os lançamentos vinculados ficam travados.
2. **Dado** diferença diferente de zero, **quando** fecho, **então** o app exige a nota de fechamento.
3. **Dado** pendências, **quando** tento fechar, **então** o app lista o que falta.
4. **Dado** fatura fechada, **quando** toco "Reabrir", **então** os lançamentos voltam a ser editáveis.

---

# Épico 7 — A receber

### HU-23 — Acompanhar o que me devem
**Como** usuário, **quero** ver quanto cada responsável me deve **para** cobrar e registrar acertos.
Fase 4 · 5 pontos · RF-ARE-01 a 03 · UC-13

1. **Dado** lançamentos da Mãe no meu cartão, **quando** abro "A receber", **então** vejo o saldo dela.
2. **Dado** o responsável, **quando** abro o extrato, **então** vejo despesas, estornos e acertos em ordem de data.
3. **Dado** um acerto "Recebido" de 100,00, **quando** registro, **então** o saldo cai 100,00.
4. **Dado** saldo negativo, **quando** vejo o responsável, **então** o app indica que eu devo a ele.
5. **Dado** a opção "Copiar resumo", **quando** toco, **então** o texto com os itens e o saldo vai para a área de transferência.

---

# Épico 8 — Reserva

### HU-24 — Acompanhar a reserva
**Como** usuário, **quero** ver o saldo da reserva e a meta mensal **para** poupar com consistência.
Fase 5 · 5 pontos · RF-RES-01 a 03

1. **Dado** aportes e despesas pagas com a reserva, **quando** abro "Reserva", **então** vejo o saldo e a evolução por mês.
2. **Dado** a despesa marcada "pago com a reserva", **quando** salvo, **então** o saldo da reserva diminui e a despesa não consome a renda do mês.
3. **Dado** uma meta mensal (valor ou percentual da receita), **quando** abro o mês, **então** vejo realizado × meta.
4. **Dado** o relatório anual, **quando** abro, **então** vejo meta × real por mês.

---

# Épico 9 — Importação e dados

### HU-25 — Importar o histórico da planilha
**Como** usuário, **quero** importar minha planilha atual **para** não perder o histórico.
Fase 3 · 8 pontos · RF-IMP-01 a 04 · UC-14

1. **Dado** o envio do `.xlsx`, **quando** o app lê, **então** lista os valores distintos de Proprietário para eu mapear.
2. **Dado** o mapeamento, **quando** avanço, **então** vejo a prévia com linhas lidas, a importar, ignoradas e pendências.
3. **Dado** valores negativos como "salario" ou "cashback", **quando** importo, **então** viram receita ou estorno com valor positivo.
4. **Dado** datas como "quinta-feira,6 de março de 2026", **quando** importo, **então** são convertidas corretamente.
5. **Dado** a mesma planilha, **quando** importo de novo, **então** nenhum lançamento é duplicado.
6. **Dado** linhas com "pg", **quando** importo, **então** os lançamentos ficam conferidos.

### HU-26 — Relatório anual
**Como** usuário, **quero** um relatório por mês do ano **para** comparar receita, despesa e reserva.
Fase 5 · 5 pontos · RF-REL-01, 02

1. **Dado** o ano, **quando** abro o relatório, **então** vejo, por mês, receita, despesa, reserva e saldo.
2. **Dado** o relatório, **quando** toco em "Exportar", **então** baixo o CSV do período.

### HU-27 — Meus dados, minha conta
**Como** usuário, **quero** exportar meus dados e excluir minha conta **para** ter controle sobre minhas informações.
Fase 5 · 5 pontos · RF-CFG-02, 03

1. **Dado** Configurações, **quando** toco "Exportar meus dados", **então** baixo um JSON com todos os cadastros, lançamentos, faturas e acertos.
2. **Dado** "Excluir minha conta", **quando** confirmo com a senha, **então** meus dados são removidos de forma definitiva e a sessão termina.

### HU-28 — Lançar sem internet e enviar depois
**Como** usuário, **quero** registrar um gasto mesmo sem rede **para** não perder nem esquecer o registro.
Fase 6 · 8 pontos · RF-LAN-13 · ADR-14

1. **CA-01** · **Dado** o app aberto e sem rede, **quando** salvo um lançamento novo, **então** ele é guardado no aparelho e a tela diz "Guardado no aparelho. Será enviado quando a rede voltar."
2. **CA-02** · **Dado** itens na fila, **quando** a rede volta, **então** são enviados em ordem de criação, um por vez, e cada um aparece uma única vez na lista.
3. **CA-03** · **Dado** um `POST` que chegou ao servidor mas cuja resposta se perdeu, **quando** a fila reenvia com a mesma chave, **então** não há lançamento duplicado.
4. **CA-04** · **Dado** que o refresh foi rotacionado e a resposta se perdeu, **quando** o app tenta renovar de novo em até 20 s com o token antigo, **então** a sessão continua e a família não é revogada.
5. **CA-05** · **Dado** o mesmo token antigo apresentado depois de 20 s, **quando** renovar, **então** a família é revogada e `AUTH_REFRESH_REUSO` é auditado.
6. **CA-06** · **Dado** que a sessão expirou com itens na fila, **quando** o usuário entra de novo, **então** a fila continua intacta e é retomada.
7. **CA-09** · **Dado** erro de rede, 429 ou 5xx no envio, **então** o item permanece pendente e é tentado de novo com espera crescente.
8. **CA-12** · **Dado** 50 itens na fila, **quando** o usuário tenta lançar offline, **então** recebe a mensagem de fila cheia e nada é gravado.
9. **CA-13** · **Dado** IndexedDB indisponível ou cota cheia, **então** a folha não oferece lançar offline e explica o motivo; nada é perdido em silêncio.
10. **CA-14** · **Dado** duas abas abertas, **quando** ambas tentam enviar a fila, **então** cada item é enviado uma vez só.
11. **CA-15** · **Dado** que o usuário nunca teve cadastros carregados neste aparelho, **então** a folha não oferece lançar offline e explica o motivo.
12. **CA-16** · **Dado** qualquer outra ação que exija rede (editar, excluir, conferir fatura), **quando** sem rede, **então** aparece "Sem conexão. Esta ação precisa de internet."

### HU-29 — Resolver itens que precisam de atenção
**Como** usuário, **quero** decidir o que fazer com um lançamento da fila que o servidor recusou **para** não perder dado nem duplicar.
Fase 6 · 3 pontos · RF-LAN-13 · ADR-14

1. **CA-07** · **Dado** um aviso de possível duplicidade (409) no envio, **então** o item vira "precisa de atenção" e o usuário escolhe "Salvar mesmo assim" ou "Descartar".
2. **CA-08** · **Dado** erro 4xx de cadastro inativo ou dado inválido no envio, **então** o item vira "precisa de atenção" com a mensagem do servidor e pode ser editado ou descartado.

### HU-30 — Limpar a fila ao sair
**Como** usuário, **quero** que sair da conta apague o que ficou no aparelho **para** que ninguém mais veja meus gastos.
Fase 6 · 2 pontos · RF-LAN-13 · ADR-14

1. **CA-10** · **Dado** dois usuários no mesmo aparelho, **então** um nunca vê nem envia itens do outro.
2. **CA-11** · **Dado** logout manual com itens pendentes, **então** o app pede confirmação de perigo antes de apagar a fila e os cadastros locais daquele usuário.
3. **Dado** exclusão de conta, **então** fila e cadastros locais são apagados.
4. **Dado** sessão expirada, **então** nada é apagado.

### HU-31 — Lançamento que respeita o tipo (T2-O3, F7)
**Como** usuário, **quero** que cada tipo de lançamento peça só o que faz sentido **para** lançar um aporte só com o valor e não classificar uma receita.
RN-LAN-12 · RN-RES-07 · critérios CA-01 a CA-22 de `docs/spec-lancamentos-por-tipo.md` (testes `T2-O3 F7 CA-xx`).

### HU-32 — Dividir uma despesa entre responsáveis (T2-O3, #10)
**Como** usuário, **quero** dividir uma compra entre mim e outras pessoas **para** que cada um deva só a sua parte.
RN-DIV-01..07 · critérios CA-D01 a CA-D23 de `docs/spec-divisao-de-lancamento.md` (testes `T2-O3 #10 CA-Dxx`, e2e em `nucleo-do-lancamento.spec.ts`).

### HU-33 — Etiquetar lançamentos de um evento (T2-O3, #8)
**Como** usuário, **quero** marcar lançamentos de uma viagem ou reforma com uma etiqueta **para** ver quanto o evento custou, em qualquer categoria e mês.
RN-ETQ-01..05 · critérios CA-E01 a CA-E14 da seção 3 da spec da onda (testes `T2-O3 #8 CA-Exx`, e2e em `nucleo-do-lancamento.spec.ts`).

### HU-34 — Ser lembrado do que vence
**Como** usuário, **quero** receber um e-mail 3 dias antes de uma fatura ou conta fixa vencer **para** não esquecer de pagar.
RF-CFG-04 · RN-LEM-01..07

Todo teste tem o ID no nome (`LEM CA-xx`), em `apps/api/src/modules/lembretes`, `apps/api/test/integracao/{lembretes,postgres,registry}`, `PaginaConfiguracoes.test.tsx` e `apps/web/e2e/lembretes.spec.ts`.

1. **CA-01** · **Dado** conta nova ou existente, **quando** nada é ligado, **então** nenhum lembrete é enviado.
2. **CA-02** · **Dado** cartão que vence dia 10, **quando** é dia 7 às 8h no fuso da pessoa, **então** sai um e-mail com o nome e a data; nas horas e dias seguintes não sai outro.
3. **CA-03** · **Dado** vencimento dia 31, **quando** o mês é mais curto, **então** vale o último dia, inclusive na virada do ano.
4. **CA-04** · **Dado** fatura importada com vencimento dia 12 e cartão com dia 10, **então** o lembrete mostra dia 12 e não há segundo aviso; com a data do PDF no dia 7, o aviso sai até o dia 7, nunca depois.
5. **CA-05** · **Dado** cartão inativo, sem dia de vencimento ou sem uso há mais de 60 dias, **então** não há lembrete.
6. **CA-06** · **Dado** fixo no débito, no crédito, pausado, encerrado e receita fixa, **então** só o do débito é lembrado.
7. **CA-07** · **Dado** fatura e dois fixos na mesma janela, **então** sai um e-mail com os três.
8. **CA-08** · **Dado** duas instâncias rodando juntas, **então** sai um e-mail por conta.
9. **CA-09** · **Dado** a API parada por 2 dias, **quando** volta, **então** o lembrete sai se ainda não venceu.
10. **CA-10** · **Dado** conta bloqueada ou cancelada, **então** nada sai.
11. **CA-11** · **Dado** qualquer lembrete, **então** não há valor nem estabelecimento na mensagem, no log ou em `envio_email`, nem nome ou endereço nos dois últimos; nome com quebra de linha não altera a mensagem.
12. **CA-12** · **Dado** duas pessoas com cartões, **então** cada uma recebe só o que é seu.
13. **CA-13** · **Dado** servidor sem SMTP, **então** a opção aparece desativada com o motivo e nada é registrado como enviado.
14. **CA-14** · **Dado** o app antigo salvando preferências, **então** os lembretes continuam como estavam.
15. **CA-15** · **Dado** um erro numa conta, **então** as outras recebem normalmente.
16. **CA-16** · **Dado** um banco com dados na versão anterior, **quando** a migração é aplicada e desfeita, **então** nada se perde.

### HU-35 — Teto por categoria
**Como** usuário, **quero** definir quanto gastar por mês em uma categoria **para** perceber antes de passar do que planejei.
RN-TET-01..06 · RF-TET-01..03

Testes `TETO CA-xx` e e2e em `teto-categoria.spec.ts`.

1. **CA-01** Dado o recurso desligado, quando o resumo é pedido, então `tetos` é `null` e nenhuma tela o menciona, mesmo com tetos gravados.
2. **CA-02** Dado um teto definido em março, quando se consulta fevereiro, março e abril, então fevereiro não tem teto e os outros têm; mudado em maio, abril mantém o antigo; removido em junho, junho não tem e maio mantém.
3. **CA-03** Dado consumo de 79,99%, 80%, 100% e 100% mais um centavo, quando avaliado, então a situação é neutra, atenção, atenção e excedido.
4. **CA-04** Dado uma despesa dividida com outra pessoa, outra paga com a reserva e um estorno, quando o consumo é calculado, então segue a RN-TET-04, com "incluir terceiros" ligado e desligado.
5. **CA-05** Dado a categoria de outra pessoa, quando se define teto nela, então 404 e nada é gravado; cada pessoa só vê os próprios tetos.
6. **CA-06** Dado valor zero, negativo, quebrado ou acima do máximo, quando enviado, então 400 com a mensagem do campo.
7. **CA-07** Dado uma categoria só com teto e nenhum uso, quando é excluída, então a exclusão funciona e os tetos somem.
8. **CA-08** Dado o app antigo, que não conhece o campo, quando salva preferências, então o recurso continua como estava.
9. **CA-09** Dado a tela do Mês com tetos, quando lida por leitor de tela, então cada um diz categoria, consumo, teto e situação; funciona a 360 px e com nome longo.
10. **CA-10** Dado a exportação e a exclusão da conta, quando rodam, então os tetos são incluídos e apagados.
11. **CA-11** Dado um banco com dados na versão anterior, quando a migração é aplicada e desfeita, então nada se perde.

### Rastreabilidade da fila offline (HU-28..30)

Cada critério tem pelo menos um teste automatizado com o ID no nome. Unidade e componente em `apps/web/src`, integração em `apps/api/test/integracao/identity`, e2e em `apps/web/e2e/fila-offline.spec.ts`.

| CA | Testes |
|---|---|
| CA-01 | `FolhaLancamentoOffline.test.tsx` (CA-01: offline, salvar guarda no aparelho…); e2e CA-01/CA-02 |
| CA-02 | `fila.test.ts` (envia em ordem; item em espera bloqueia os seguintes); `ProvedorFilaOffline.test.tsx` (evento online); e2e CA-01/CA-02 |
| CA-03 | `fila.test.ts` (mesma chave; resposta perdida); `FolhaLancamentoOffline.test.tsx` (POST com erro de rede enfileira com a mesma chave); e2e CA-03 |
| CA-04, CA-05 | `sessao.int.test.ts` e `http.int.test.ts` (janela de 20 s; corrida; reuso fora da janela) |
| CA-06 | `fila.test.ts` (PAUSAR_SESSAO); `ProvedorFilaOffline.test.tsx`; `SaidaFilaOffline.test.tsx` (sessão expirada não apaga); e2e CA-06 |
| CA-07 | `classificar.test.ts`; `fila.test.ts`; `ItemDaFila.test.tsx` |
| CA-08 | `classificar.test.ts`; `fila.test.ts`; `ItemDaFila.test.tsx` |
| CA-09 | `fila.test.ts` (espera crescente; item em espera); `ProvedorFilaOffline.test.tsx` (503) |
| CA-10 | `armazem-memoria.test.ts`; `fila.test.ts`; `cadastros-locais.test.ts`; `ProvedorFilaOffline.test.tsx`; `SaidaFilaOffline.test.tsx` |
| CA-11 | `SaidaFilaOffline.test.tsx`; e2e CA-11 |
| CA-12 | `fila.test.ts`; `FolhaLancamentoOffline.test.tsx` |
| CA-13 | `fila.test.ts` (indisponível; cota); `FolhaLancamentoOffline.test.tsx` |
| CA-14 | `ProvedorFilaOffline.test.tsx` (trava entre abas) |
| CA-15 | `cadastros-locais.test.ts`; `FolhaLancamentoOffline.test.tsx` |
| CA-16 | `FolhaLancamentoOffline.test.tsx` (editar sem rede) |
