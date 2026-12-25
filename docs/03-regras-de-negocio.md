# 03 — Regras de negócio

## Acesso e contas (RN-USR)

- **RN-USR-01** Enquanto o modo do cadastro for `FECHADO` (padrão), não existe cadastro público: a conta nasce de um convite. Os outros modos seguem as RN-ABE (D-12).
- **RN-USR-02** O convite tem e-mail, papel (`ADMIN`, `SUPORTE`, `FINANCEIRO` ou `USER`) e validade (padrão 7 dias, entre 1 e 30). O token tem 32 bytes aleatórios, uso único, e o banco guarda só o hash.
- **RN-USR-03** A conta criada pelo convite usa o e-mail do convite. O convidado não altera o e-mail.
- **RN-USR-04** Convite expirado, revogado ou usado não aceita novo uso. O administrador pode reemitir.
- **RN-USR-05** Não há e-mail duplicado entre contas. Convite para e-mail já cadastrado é recusado.
- **RN-USR-06** Usuário bloqueado perde acesso de imediato. As sessões dele são revogadas.
- **RN-USR-07** O sistema mantém ao menos um administrador ativo. Bloquear, excluir ou passar o último a qualquer outro papel é recusado (RN-PAP-04).
- **RN-USR-08** O administrador não consulta lançamentos, faturas, cadastros financeiros nem relatórios de outro usuário. Ele só vê dados de conta (nome, e-mail, papel, status, último acesso) e, desde a T2-O4 (D-11), plano, status da assinatura e contagens de uso, nunca valores. Vê também as cobranças do serviço (plano, valor, meio e situação), que são do negócio (D-13, T2-O7). Vale igual para `SUPORTE` e `FINANCEIRO`, cada um com as permissões da RN-PAP-01.
- **RN-USR-09** Excluir um usuário remove todos os dados dele de forma definitiva, após confirmação por digitação do e-mail. As cobranças do serviço ficam sem ligação com a pessoa (RN-USR-12).
- **RN-USR-10** *(login: substituída pela RN-USR-14, D-10)* Cinco falhas de senha seguidas na **troca de senha** e na **exclusão da própria conta** (usuário já autenticado) bloqueiam a troca e o login da conta por 15 minutos; o login correto zera o contador. Falhas no próprio login já não travam a conta.
- **RN-USR-11** Reuso de um refresh token já consumido revoga toda a família de tokens daquela sessão, **salvo** se o mesmo token for reapresentado em até 20 s do consumo (`JANELA_REUSO_REFRESH_MS`): é retentativa legítima (resposta de renovação perdida, abas renovando juntas) e emite um token novo na mesma família, sem revogar e sem auditar reuso. Token revogado (logout) continua recusado.
- **RN-USR-12** Excluir a conta (pelo próprio usuário, com senha, ou pelo administrador, com o e-mail) remove todos os dados financeiros, sessões, links e o convite aceito; convites criados pela conta ficam sem autor; a linha da lista de espera e os pedidos de cadastro do e-mail também saem. A auditoria guarda só ids: o e-mail no detalhe dos eventos de convite é anulado, o contador de taxa guarda só o SHA-256 do e-mail ou do IP e some em até 8 dias, e o IP é anulado onde a conta excluída é a autora ou o alvo de evento sem autor (o IP do administrador é preservado) (decisão da Fase 5). A assinatura no gateway de pagamento é cancelada e as cobranças do serviço ficam desvinculadas da pessoa (T2-O7).
- **RN-USR-13** Token de API (RF-AUT-09, ADR-15): só o dono, com sessão de pessoa, cria, lista e revoga os seus; o token claro (`ext_...`) aparece uma única vez e o servidor guarda só o hash. Validade obrigatória de 1 a 365 dias; escopos `lancamentos:criar` e `cadastros:ler`. Vale apenas nas rotas de `/agente`, nunca em rota de sessão, de conta ou de admin, e nunca gere tokens. Token desconhecido, expirado, revogado ou de usuário não ativo responde o mesmo 401; escopo insuficiente, 403. Plano sem `tokenApi` (RN-FUN-01): criar responde 422 e usar responde 403 `FUNCIONALIDADE_NAO_INCLUIDA`; o token não é revogado e volta a valer com o plano. Limites por token, conforme o dono: administrador 100 por minuto e 1000 por dia; os outros papéis, 20 por minuto e 300 por dia (RN-PAP-06). O admin pode ajustar o limite de um usuário (`PUT /admin/usuarios/:id/limites-token`, auditado como `USUARIO_LIMITES_TOKEN_ALTERADOS`); o ajuste prevalece sobre o padrão do papel e `null` volta ao padrão. Lançamento criado por token leva `origem = AGENTE` e segue todas as regras do lançamento (competência, duplicidade, idempotência, isolamento). Excluir a conta apaga os tokens.
- **RN-USR-14** Atraso progressivo no login (D-10, M-06): as falhas de senha contam por par (e-mail normalizado, IP; em IPv6, o bloco /64), exista a conta ou não. Até a 3ª falha seguida não há atraso; a partir da 4ª o par espera 1, 2, 4, 8… segundos (teto de 15 min) e a tentativa durante a espera responde `423 LOGIN_BLOQUEADO_TEMPORARIAMENTE` com `segundosRestantes`, sem consultar a conta. Login correto zera o par; 1 h sem falhas também. A resposta e o tempo são iguais para e-mail inexistente e existente, e a conta de ninguém é travada por terceiros. Ressalva: conta com bloqueio de 15 min vindo da RN-USR-10 responde 423 `LOGIN_BLOQUEADO` (só se provoca com sessão da própria conta). Sem IP resolvido, a chave usa `sem-ip`: a premissa é que o proxy sempre repassa `X-Real-IP`. O contador é por par; quem rotaciona IPs é contido só pelo limite de 10 logins por IP em 15 min (risco residual aceito). Desde a T2-O6 (E2, ADR-19) o estado fica no PostgreSQL (`limite_de_taxa`): vale entre instâncias e sobrevive ao deploy.
- **RN-USR-15** Cada e-mail recebe no máximo 3 links de redefinição de senha por hora. Acima disso a resposta é a mesma (HU-02), nenhum e-mail sai e o último link continua valendo.

## Isolamento (RN-ISO)

- **RN-ISO-01** Toda tabela de dados financeiros tem `usuario_id`. Toda consulta e toda escrita filtram por ele.
- **RN-ISO-02** Referências cruzadas (meio, responsável, categoria) devem pertencer ao mesmo usuário do lançamento. A camada de aplicação valida.
- **RN-ISO-03** Recurso inexistente ou de outro usuário responde com 404 igual, sem distinção.

## Abertura do cadastro (RN-ABE, T2-O6, ADR-19)

- **RN-ABE-01** O cadastro público só existe no modo efetivo `ABERTO`. Em `LISTA_DE_ESPERA` a pessoa deixa só o e-mail; em `FECHADO` os dois pedidos respondem `403 CADASTRO_FECHADO` e nada é gravado. O modo muda em Admin → Cadastro, sem deploy, e fica na auditoria.
- **RN-ABE-02** Todo pedido (cadastro ou lista) exige hCaptcha válido e e-mail não descartável, e passa pelos limites: 5 por hora por IP, 3 por dia por e-mail e, por hora, 3 por domínio ou 60 quando o domínio é de um provedor público (gmail.com, outlook.com…). No limite por e-mail, `+tag` e os pontos do Gmail contam como a mesma caixa; o e-mail gravado não muda. Domínio com ponto sobrando (`gmail.com.`) é recusado. O CAPTCHA vem antes dos limites por e-mail e domínio, para ninguém gastar a cota de outra pessoa sem resolvê-lo. Com o hCaptcha ou o contador fora do ar, o pedido é recusado.
- **RN-ABE-03** A conta só é criada na confirmação, pelo link enviado ao e-mail (uso único, 24 h, só o hash guardado). É nela que a pessoa define nome e senha. Conta, assinatura no plano padrão, cadastros iniciais, aceites e sessão nascem na mesma transação. Link usado, vencido, adulterado ou de e-mail que já virou conta responde `422 TOKEN_INVALIDO`.
- **RN-ABE-04** A resposta ao pedido é a mesma exista ou não conta com o e-mail (RN-USR-05 preservada). Quem já tem conta recebe só um aviso por e-mail.
- **RN-ABE-05** O teto conta contas ativas e bloqueadas. Atingido, o modo efetivo vira `LISTA_DE_ESPERA` sem mudar o configurado; subir o teto devolve o `ABERTO`. Confirmar com o teto cheio responde `CADASTRO_FECHADO` sem gastar o link. Convite do admin vale acima do teto. Quem foi liberado sai da lista 30 dias depois; quem não foi, 180 dias depois de entrar, sem aviso.
- **RN-ABE-06** Não se muda o modo para `ABERTO` sem hCaptcha, SMTP, termos vigentes e plano padrão com limites, nem para `LISTA_DE_ESPERA` sem hCaptcha e termos vigentes: `422 ABERTURA_BLOQUEADA` com `faltas` (D-12).

## Termos e privacidade (RN-TER, T2-O6)

- **RN-TER-01** Pedir o cadastro exige aceitar a versão vigente dos termos e da política de privacidade; entrar na lista, só a da política (`422 ACEITE_OBRIGATORIO`). O aceite guarda tipo, versão e data, nunca o texto nem o IP, e entra na exportação dos dados.
- **RN-TER-02** Mudou a versão, a sessão traz `aceiteNecessario` e o app bloqueia o uso até a pessoa aceitar; Meus dados continua acessível, para exportar ou excluir a conta. A API não recusa chamadas por falta de aceite (risco aceito), salvo ao contratar um plano, que responde `ACEITE_OBRIGATORIO` (RN-COB-08). Sem `TERMOS_CONTROLADOR` e `TERMOS_CONTATO` não há termo vigente e ninguém é cobrado.

## Cadastros (RN-CAD)

- **RN-CAD-01** Todo usuário tem um responsável titular. Ele não é excluído nem inativado.
- **RN-CAD-02** Meio de pagamento `CREDITO` exige dia de fechamento e dia de vencimento (1 a 31).
- **RN-CAD-03** Nomes são únicos por usuário dentro do tipo de cadastro (sem diferença de maiúsculas).
- **RN-CAD-04** Item com lançamentos vinculados só pode ser inativado. Item sem vínculo pode ser excluído.
- **RN-CAD-05** Item inativo não aparece nos seletores de novos lançamentos, mas continua nos históricos e filtros.
- **RN-VEI-01** Veículo é cadastro do usuário, com nome único sem diferenciar maiúsculas; guarda só apelido e combustível padrão. Pode ser inativado e só é excluído quando não tem abastecimento (`CADASTRO_EM_USO`). 
- **RN-VEI-02** O abastecimento é opcional: despesa sem veículo não tem linha de abastecimento e não entra em estatística. Litros ausentes são derivados do valor (`round(valor × 10000 ÷ preço em milésimos)`); o informado prevalece. Preço em milésimos de real e litros em mililitros, sempre inteiros.
- **RN-VEI-03** Só `DESPESA` à vista pode ter abastecimento: receita, estorno, aporte, parcela e fixo respondem `422 ABASTECIMENTO_NAO_APLICAVEL`. Veículo inativo não recebe abastecimento novo (`VEICULO_INATIVO`); os existentes continuam visíveis e editáveis. Em fatura fechada o abastecimento é imutável (RN-LAN-09).
- **RN-VEI-04** O odômetro de um veículo cresce com a data (empate de data, por odômetro): cada abastecimento fica estritamente entre o anterior e o seguinte, senão `422 ODOMETRO_INCOERENTE` com os km vizinhos na mensagem. Vale na criação, na edição e ao mudar a data.
- **RN-VEI-05** O consumo é calculado entre dois tanques cheios consecutivos: km rodados ÷ litros abastecidos depois do primeiro, inclusive os de abastecimentos parciais no meio. Parcial não gera segmento. O consumo de um período é ponderado (soma dos km ÷ soma dos litros), não a média dos segmentos.
- **RN-VEI-06** Se os dois tanques cheios do segmento são de combustíveis diferentes (carro flex), o segmento não gera consumo, para não misturar etanol e gasolina. Os litros e o gasto continuam nos totais. *(Q-3, decidida em 2026-12-18.)*
- **RN-VEI-07** Sem segmento completo no período, consumo e custo por km ficam nulos ("dados insuficientes"), nunca zero. Estatísticas usam a **data do abastecimento**, não a competência (CA-16), e os padrões do período são os últimos 12 meses até hoje, no fuso do usuário, quando `de`/`ate` não vêm.

## Lançamentos (RN-LAN)

- **RN-LAN-01** O valor é sempre positivo. O tipo define o efeito: `DESPESA` e `APORTE_RESERVA` saem; `RECEITA` e `ESTORNO` entram.
- **RN-LAN-02** `ESTORNO` abate despesas: cashback, reembolso, devolução. Ele reduz o total de despesas do mês e do responsável.
- **RN-LAN-03** **Competência.** Para meio de pagamento de crédito com dia de fechamento, a competência depende da convenção escolhida pelo usuário em Configurações (`convencaoCompetencia`, D-09). `INICIO_CICLO` (padrão): a fatura é do mês em que o ciclo começa; com fechamento no dia 2, de 03/12 a 02/01 a competência é dezembro (dia ≤ fechamento cai no mês anterior, salvo fechamento no último dia do mês anterior, quando o ciclo começa no dia 1). `FIM_CICLO`: a fatura é do mês em que fecha; dia ≤ fechamento é o mês da data, e depois, o mês seguinte. Fechamento maior que o último dia do mês vale o último dia. Para os demais meios, é o mês da data. Mudar a convenção vale para os próximos cálculos; lançamentos gravados não são recalculados.
- **RN-LAN-04** O usuário pode forçar outra competência. O lançamento fica marcado `competencia_manual` e a regra automática não o recalcula.
- **RN-LAN-05** Alterar a data ou o meio de pagamento recalcula a competência, exceto se for manual.
- **RN-LAN-06** Despesa ou estorno sem categoria é válido e aparece em "Pendentes de classificação". Receita e aporte à reserva não têm categoria (RN-LAN-12) e nunca aparecem ali (T2-O3).
- **RN-LAN-07** Possível duplicidade: mesmo usuário, mesma data, mesmo valor e mesmo estabelecimento normalizado. O app alerta e o usuário decide.
- **RN-LAN-08** Lançamento conferido exige confirmação extra para alterar valor, data, meio, competência ou tipo, e exclusão; confirmada a alteração, o vínculo com o item da fatura é desfeito (decisão da Fase 4).
- **RN-LAN-09** Lançamento de fatura fechada não aceita alteração de valor, data, meio, competência ou tipo, nem exclusão, até a reabertura da fatura (decisão da Fase 4).
- **RN-LAN-10** A data não pode estar mais de 366 dias à frente de hoje. Parcelas futuras geradas pelo sistema ficam isentas.
- **RN-LAN-12** Cada tipo aceita só os campos que fazem sentido; campo que não se aplica ao tipo é recusado com `422 LANCAMENTO_CAMPO_NAO_APLICAVEL`, nunca ignorado. Receita: sem categoria e sem cartão de crédito. Aporte à reserva: sem categoria e sem meio de pagamento; a descrição é "Reserva" e o responsável é o titular. Trocar o tipo de um lançamento existente exige limpar o que deixa de se aplicar (a interface limpa e avisa). O agente (token de API) registra só `DESPESA` e `ESTORNO` (`422 LANCAMENTO_TIPO_NAO_PERMITIDO`). Decisões Q-2 a Q-4 da T2-O3.
- **RN-LAN-11** O estabelecimento é normalizado para busca e sugestão: minúsculas, sem acento, sem pontuação, sem espaços duplicados.
- **RN-LAN-13** Excluir um lançamento permite desfazer por 10 minutos (`POST /lancamentos/:id/restaurar`, só com sessão); depois, `409 RESTAURACAO_EXPIRADA`. O aviso "Excluído. Desfazer" fica 8 s na tela, e o prazo para enquanto o botão tem o foco ou o ponteiro; a folga cobre rede lenta e nova tentativa. Repetir o pedido devolve o lançamento atual. Vale para a exclusão de um lançamento, não para cancelar parcelamento nem para excluir fixo, acerto, cadastro ou fatura (C-01).
- **RN-LAN-14** Desfazer devolve o lançamento com o mesmo id, competência, origem, data de criação, divisão, abastecimento e as etiquetas que ainda existirem.
- **RN-LAN-15** O lançamento volta não conferido e sem vínculo com item de fatura: a exclusão já desfez a conferência (RN-LAN-08) e o item pode ter sido casado com outro.
- **RN-LAN-16** Não volta, com `409 RESTAURACAO_INDISPONIVEL` e sem gravar nada, se algo de que depende sumiu (cartão, responsável, categoria, veículo, fixo, importação, ou parcelamento cancelado ou editado depois da exclusão) ou se o lugar foi ocupado (fixo gerado de novo no mês, parcela ou importação repetida).
- **RN-LAN-17** O lançamento restaurado conta na cota do mês pela data de criação original (RN-PLA-02). Se a cota encheu com lançamentos novos, `COTA_EXCEDIDA` e nada muda.
- **RN-LAN-18** A cópia do excluído (`lancamento_excluido`) é apagada ao restaurar, pelo expurgo diário depois de 1 dia e junto com a conta. Enquanto existe, entra na exportação dos dados (seção `lancamentosExcluidos`, RF-CFG-02) e nunca vai a log nem a mensagem de erro.

## Divisão de lançamento (RN-DIV)

- **RN-DIV-01** Uma `DESPESA` ou um `ESTORNO` pode ser dividido entre 2 a 10 responsáveis ativos do próprio usuário, sem repetir responsável; a soma das partes é exatamente o valor do lançamento, em centavos. O responsável principal precisa estar entre as partes. Violações: `DIVISAO_MINIMO_DOIS`, `DIVISAO_RESPONSAVEL_REPETIDO`, `DIVISAO_SOMA_INVALIDA`, `DIVISAO_PRINCIPAL_AUSENTE` (422).
- **RN-DIV-02** Na divisão em partes iguais, o resto de centavos vai de 1 em 1, começando pelo principal (R$ 100,01 em duas partes: 50,01 e 50,00). O cliente calcula; o servidor só valida a soma.
- **RN-DIV-03** Totais por responsável (RF-MES-04), saldo a receber (RN-ARE-02), `incluir_terceiros_no_saldo` (RN-ARE-04) e o extrato por responsável usam a parte de cada um (visão `lancamento_parte`), não o valor inteiro.
- **RN-DIV-04** A divisão não altera competência, fatura, conferência, parcelas nem o total do mês. Quando o valor do lançamento muda (edição ou ajuste à fatura), as partes são reescaladas na mesma proporção, pelo maior resto, com no mínimo 1 centavo por parte e soma exata (no ajuste à fatura, valor menor que o número de partes desfaz a divisão). Na edição pela API, quem muda o valor de um lançamento dividido reenvia a `divisao` com a soma nova (o app já faz isso); sem isso, `DIVISAO_SOMA_INVALIDA`.
- **RN-DIV-05** Desfazer a divisão (`divisao: []`) devolve o lançamento inteiro ao responsável principal. Editar um lançamento dividido sem enviar `divisao` mantém a divisão e a revalida.
- **RN-DIV-06** `RECEITA` e `APORTE_RESERVA` não se dividem. Mudar o responsável em lote de um lançamento dividido é recusado (`LANCAMENTO_DIVIDIDO`). Parcelas e fixos não herdam divisão; reescrever um parcelamento limpa a divisão das parcelas. O agente não divide.
- **RN-DIV-07** Excluir o lançamento ou a conta remove a divisão em cascata; a exportação dos dados inclui a seção `divisoes` (RF-CFG-02). Responsável inativo não entra numa divisão nova.

## Etiquetas (RN-ETQ)

- **RN-ETQ-01** O usuário cria, renomeia e exclui etiquetas próprias. O nome é único por usuário, comparado normalizado (RN-LAN-11: sem caixa, acento nem espaço repetido), tem até 40 caracteres e a quantidade de etiquetas por usuário é o limite `etiquetas` do plano (RN-PLA-02; o teto fixo de 200 saiu na T2-O4). Nome repetido responde `ETIQUETA_NOME_REPETIDO` 409; o estouro, `COTA_EXCEDIDA` 422.
- **RN-ETQ-02** Um lançamento tem de 0 a 10 etiquetas, de qualquer tipo. Na edição, `etiquetaIds` ausente mantém e `[]` limpa. Etiqueta de outro usuário responde 404, igual à inexistente. O agente (token de API) não etiqueta.
- **RN-ETQ-03** O total de uma etiqueta é a soma de DESPESA menos ESTORNO dos lançamentos etiquetados, pelo valor inteiro, sem olhar a divisão. A etiqueta marca o evento, não a pessoa.
- **RN-ETQ-04** Excluir a etiqueta remove só os vínculos. Excluir o lançamento ou a conta remove os vínculos em cascata. A exportação inclui `etiquetas` e `vinculosEtiqueta`.
- **RN-ETQ-05** Etiquetar (no formulário ou em lote) não altera competência, fatura, conferência nem os totais do mês. Fixo e parcelamento não herdam etiqueta nesta versão.

## Planos, assinatura e cota (RN-PLA)

- **RN-PLA-01** Todo usuário tem exatamente uma assinatura (plano, status, limites extras, cortesia). Sem assinatura vale o plano padrão. Os planos de origem são `FUNDADOR` (sem limite, padrão, para as contas existentes), `GRATUITO` e `PESSOAL`; o admin edita nome, limites, ativo e padrão sem deploy, e há sempre um único plano padrão ativo (`PLANO_PADRAO_INVALIDO`).
- **RN-PLA-02** Limites por recurso: `lancamentosPorMes`, `faturasPorMes`, `mesesDeHistorico`, `meiosPagamento`, `responsaveis`, `veiculos`, `recorrencias`, `etiquetas`, `tokensApi`. Recurso ausente = sem limite. O limite efetivo é o do plano com `limites_extra` por cima. "Por mês" conta pela data de criação, no mês civil de `America/Campo_Grande`; parcelamento conta as N parcelas; lançamentos gerados automaticamente (fixos) contam, mas nunca são recusados. A janela de histórico vale só ao criar ou importar (mês atual menos N é aceito, N+1 é recusado).
- **RN-PLA-03** O estouro responde `422 COTA_EXCEDIDA` com `recurso`, `limite` e `uso` no problema e não grava nada. Toda classe de caso de uso financeiro declara a sua relação com a cota (`application/declaracoes-de-cota.ts`); uma varredura de teste quebra a CI se uma classe nova ficar sem declaração.
- **RN-PLA-04** Assinatura `SOMENTE_LEITURA` ou `CANCELADA` recusa toda escrita financeira (`422 CONTA_SOMENTE_LEITURA`). Consulta, exportação e ações de conta (trocar senha, sair, revogar token, excluir a conta) continuam.
- **RN-PLA-05** O usuário vê o próprio plano, status, limites e uso em `GET /eu/plano` (Mais → Meu plano). O usuário pode pedir ampliação (`POST /eu/plano/ampliacao`): o pedido fica na auditoria (`AMPLIACAO_SOLICITADA`) para o admin atender. A resposta traz também a origem do plano (padrão, cortesia, teste ou paga), os prazos, a carência e se renova sozinho. O admin vê plano, status e **contagens** de uso na lista de usuários, nunca valores, descrições nem categorias (D-11).
- **RN-PLA-06** Mudança de plano, de limites ou de assinatura exige motivo (`MOTIVO_OBRIGATORIO`) e é auditada (`PLANO_ALTERADO`, `ASSINATURA_ALTERADA`). Cortesia exige fim futuro de até 1 ano (`CORTESIA_SEM_FIM`); o admin não coloca a própria conta em somente leitura ou cancelada (`ASSINATURA_PROPRIA_BLOQUEADA`); ao vencer, a conta volta ao plano de antes, calculado na leitura, sem rotina agendada. Com o plano pago em vigor, o admin muda cota extra e situação, mas trocar o plano ou dar cortesia responde `ASSINATURA_COM_COBRANCA`; bloquear o acesso ou pôr a conta em `SOMENTE_LEITURA` ou `CANCELADA` encerra a assinatura no cartão, e desbloquear não a reativa (T2-O7).

## Cobrança, teste e funcionalidades (RN-COB, RN-TES, RN-FUN, T2-O7, ADR-20)

- **RN-COB-01** O plano só é vendido com `venda_ativa` e todas as condições da D-13. Faltando uma, `VENDA_INDISPONIVEL` diz qual; quem já paga não é afetado: pode renovar o próprio plano por Pix com a venda desligada ou sem uma das condições. Na renovação só são exigidos o gateway (sem ele não há como cobrar) e o plano padrão com limites (RN-COB-03).
- **RN-COB-02** Cada pagamento aprovado vale um mês civil. Se foi aprovado até o fim do período anterior mais a carência, começa no **fim do período anterior**: a data não escorrega e os dias de carência usados são descontados. Se foi depois, começa na data da aprovação, que passa a ser o novo dia de referência. O primeiro começa no fim do teste ou da cortesia do mesmo plano, se ainda não passou. Vale a data de aprovação do gateway, não a do processamento. Quem começa em 31/01 vence em 28/02 (ou 29) e depois em 31/03.
- **RN-COB-03** Os períodos são sempre recalculados em ordem, a partir das cobranças `PAGA`; `pago_ate` é o fim do último. `fim_em` é o maior entre `gratis_ate` e `pago_ate` mais a carência; com a renovação cancelada, a carência é zero. Um novo pagamento limpa o cancelamento. A carência vigente é gravada em cada cobrança, para que mudar a configuração não altere o passado. Passado `fim_em`, vale `plano_apos_fim_id`, que teste e pagamento gravam com o plano padrão; por isso nenhum dos dois, nem o Pix manual, é aceito enquanto o padrão for um plano sem limites.
- **RN-COB-04** Só consulta autenticada ao gateway confirma um pagamento de cartão ou Pix. O id consultado é o que entrou na assinatura (o da URL), com o formato validado, nunca o do corpo. Webhook sem assinatura válida responde 401 e nada é gravado. Não há recusa por idade: o gateway reenvia a cada 15 minutos, e um aviso repetido só provoca outra consulta. O endereço de retorno do navegador nunca libera acesso.
- **RN-COB-05** Uma mudança no gateway é aplicada uma vez, com travas na ordem `usuario` → `assinatura`. Resposta mais antiga que a última aplicada (`versao_gateway`) é ignorada. O evento é processado logo após ser gravado; uma varredura a cada minuto, com `FOR UPDATE SKIP LOCKED`, refaz os que falharam. Valor, moeda ou referência diferentes do esperado não liberam acesso e geram alerta.
- **RN-COB-06** Estorno e contestação tiram a cobrança da sequência e recalculam a vigência; o teste ou a cortesia que ainda restar volta a valer. Devolvido o dinheiro do cartão (estorno ou contestação perdida), a assinatura que o cobrou é encerrada no gateway; contestação em análise não encerra. Pagamento aprovado sem conta (excluída no meio do caminho) é reembolsado e gera alerta.
- **RN-COB-07** Cada conta tem no máximo uma assinatura viva no gateway e uma cobrança Pix pendente (válida por 24 h; repetir o pedido devolve o mesmo link). Pedir o cartão encerra o Pix aberto, e o contrário também; um Pix encerrado aqui e pago lá ainda vale um mês. Com cartão ativo ou pausado pelo gateway, contratar responde `ASSINATURA_JA_ATIVA`; cancelar libera. No fim da carência a assinatura do cartão é encerrada, mas a que foi feita nos últimos 2 dias espera a primeira cobrança, sem dar acesso extra. O Pix do mês seguinte abre 10 dias antes do vencimento.
- **RN-COB-08** Contratar exige aceite da versão vigente dos termos e da privacidade (RN-TER-02).
- **RN-COB-09** Nenhum dado de cartão, CPF ou conta bancária do pagador é recebido, gravado ou posto em log. O adaptador lê só os campos de que precisa da resposta do gateway, e o log e a coluna `erro` levam só ids e o tipo do erro.
- **RN-COB-10** Avisos por e-mail: teste acabando (3 dias antes), Pix a vencer (5 dias e 1 dia antes), pagamento recusado ou vencido (na hora e no 5º dia da carência), volta ao Gratuito e confirmação de cada pagamento. Cada um sai uma vez, pela rotina, a partir de `aviso_cobranca`. Conta bloqueada não recebe aviso de prazo; recibo e estorno continuam saindo.
- **RN-TES-01** Conta nova, por convite ou cadastro público, começa no teste quando há plano de teste definido e o plano padrão tem limites. O teste é único por conta. Contas existentes não ganham teste automático.
- **RN-TES-02** Cupom acrescenta dias do plano de teste, um por conta, só para quem nunca pagou. O uso é contado com trava, sem passar de `max_usos`.
- **RN-FUN-01** Funcionalidade fora do plano responde `FUNCIONALIDADE_NAO_INCLUIDA`; dados já criados continuam visíveis. Sem `modo503020`, o modo se comporta como desligado (D-03) e a preferência fica guardada. Sem `tokenApi`, os tokens existentes param de funcionar e voltam com o plano.

## Papéis administrativos (RN-PAP, T2-O8, ADR-21)

- **RN-PAP-01** Cada rota `/admin` exige uma permissão, e a tabela é fixa no código. Rota sem permissão própria exige `SISTEMA`.

| Permissão | ADMIN | SUPORTE | FINANCEIRO | O que abre |
|---|---|---|---|---|
| `CONTAS_VER` | sim | sim | sim | lista de usuários |
| `CONTAS_ATENDER` | sim | sim | não | bloquear, desbloquear e redefinição de senha |
| `COBRANCAS_VER` | sim | sim | sim | cobranças do serviço |
| `PAGAMENTO_REGISTRAR` | sim | não | sim | pagamento manual |
| `METRICAS_VER` | sim | não | sim | métricas do negócio |
| `SISTEMA` | sim | não | não | todo o resto: papel, exclusão, convites, planos, assinatura, limites de token, cadastro, venda, cupons, painel e auditoria |

- **RN-PAP-02** Só `ADMIN` age sobre conta que não seja `USER`, o que inclui a própria. Vale para bloquear, desbloquear, redefinir senha e registrar pagamento; a recusa é `403 ACESSO_NEGADO` e nada muda. Conta inexistente segue 404.
- **RN-PAP-03** Quem não é `ADMIN` nunca recebe o link de redefinição: a resposta traz só `emailEnviado` e `expiraEm`. Sem SMTP, `409 EMAIL_NAO_CONFIGURADO`, sem criar link nem invalidar o pendente.
- **RN-PAP-04** A garantia do último `ADMIN` (RN-USR-07) vale para qualquer papel de destino e para rebaixamentos simultâneos.
- **RN-PAP-05** Mudança de papel vale no pedido seguinte, sem novo login.
- **RN-PAP-06** `SUPORTE` e `FINANCEIRO` usam os limites de token de API do `USER`. Token de API nunca alcança rota administrativa.
- A auditoria grava em `papelDoAtor` o papel de quem agiu, quando é administrativo.

## Métricas do negócio (RN-MET, T2-O8)

- **RN-MET-01** Só contagens e valores do serviço. Nada de valor, descrição, categoria, saldo ou fatura de pessoa (D-04, D-11, D-13).
- **RN-MET-02** Nenhum nome, e-mail ou id na resposta. Toda proporção vem com numerador e denominador; sem denominador a tela mostra "—", nunca 0%.
- **RN-MET-03** Ativação é ter 5 lançamentos criados nos 7 primeiros dias, contando os gerados por fixos que a pessoa cadastrou. Mês civil de Campo Grande. O mês atual aparece como parcial.
- **RN-MET-04** Só contas com papel `USER` hoje entram. Excluir a conta a tira de cadastros e ativação, mas a cobrança dela continua no recebido.
- **Ativação:** das contas criadas no mês, quantas criaram 5 lançamentos ou mais nos primeiros 7 dias. Cada parcela de uma compra parcelada é um lançamento. Conta com menos de 7 dias fica "em observação", fora da proporção.
- **Conversão do teste:** dos testes que terminaram no mês, quantos têm pagamento até 7 dias depois do fim. Quem paga outro plano durante o teste termina o teste no pagamento. Teste terminado há menos de 7 dias fica "em observação". Conta em cortesia não entra.
- **Cancelamentos:** uma vez por conta, no mês em que cancelou a renovação ou, sem isso, no mês em que o período pago venceu, inclusive na carência. É o estado de hoje: quem volta a pagar deixa de contar no mês antigo.
- **Pagantes hoje:** contas com período pago ainda valendo. **Receita recorrente mensal:** soma da última cobrança paga de cada pagante sem renovação cancelada. **Recebido:** cobranças pagas no mês, sem as estornadas nem as contestadas.

## E-mail transacional (RN-EML)

- **RN-EML-01** O envio de convite e de redefinição tenta até 3 vezes (0, 2 s e 10 s) e registra o desfecho em `envio_email` (tipo, status, tentativas, código do erro), sem endereço, assunto nem corpo. Sem SMTP o app sobe com aviso no log e alerta `EMAIL_NAO_CONFIGURADO` no painel do admin; falhas das últimas 24 h viram `EMAIL_FALHAS_24H`. Mudança de plano ou situação feita pelo admin avisa o usuário por e-mail (tipo `AVISO`, sem valores). O estado de verificação existe desde já (`usuario.email_verificado_em`, visível ao admin): conta criada por convite ou pelo operador nasce verificada, porque o link chegou ao próprio e-mail. A confirmação por link para cadastro público entra na T2-O6 (A1), que grava nulo até confirmar. A resposta de `/auth/senha/esqueci` não muda com o desfecho do envio (anti-enumeração).

## Reserva (RN-RES)

- **RN-RES-01** `APORTE_RESERVA` aumenta o saldo da reserva.
- **RN-RES-02** Despesa com `pago_com_reserva = 1` diminui o saldo da reserva.
- **RN-RES-03** Despesa paga com a reserva entra nos totais por categoria e por responsável, e sai do saldo do mês, pois não consome a renda do mês.
- **RN-RES-04** Aporte é saída de caixa do mês, mas não entra como despesa nos totais de consumo. No 50/30/20 o aporte conta em Poupança/Dívidas, conforme RN-ORC-04.
- **RN-RES-05** Saldo da reserva = soma dos aportes − soma das despesas pagas com a reserva, até a data de consulta. O saldo é por data do lançamento; a evolução mensal é por competência (decisão da Fase 5).
- **RN-RES-07** O aporte à reserva não tem meio de pagamento: a reserva é única do usuário e não é separada por conta. A competência do aporte é o mês da data, sem deslocamento de fatura. O fixo do tipo aporte também não tem meio (T2-O3).
- **RN-RES-06** A meta da reserva vale a partir da competência em que é definida (valor ou percentual inteiro da receita do mês) até a próxima definição; "sem meta" também é uma definição. Realizado do mês = aportes da competência (decisão da Fase 5).

## Fixos e parcelas (RN-REC, RN-PAR)

- **RN-REC-01** A geração do mês cria um lançamento por recorrência ativa cuja vigência cobre a competência. A chave `(recorrencia_id, competencia)` é única, e a geração repetida não duplica.
- **RN-REC-02** O dia do lançamento é `dia_mes`. Se o mês for mais curto, usa o último dia.
- **RN-REC-03** Recorrência de valor variável gera o lançamento com o valor do mês anterior (ou o padrão) e `a_confirmar = 1`. Editar o valor limpa a marca.
- **RN-REC-04** Pausar ou encerrar recorrência não altera lançamentos já gerados. Encerrar define `fim_competencia`.
- **RN-PAR-01** Criar parcelamento gera as N parcelas de uma vez, com `parcela_numero` de 1 a N e competências consecutivas a partir da primeira.
- **RN-PAR-02** O valor da parcela é informado. O total é parcela × N.
- **RN-PAR-03** Cancelar parcelamento remove as parcelas futuras não conferidas. Parcelas já conferidas permanecem.
- **RN-PAR-04** Editar valor, categoria ou responsável de um parcelamento atualiza só as parcelas futuras não conferidas.
- **RN-PAR-05** A descrição exibida da parcela segue o padrão `estabelecimento n/N`.

## Lembretes de vencimento (RN-LEM)

- **RN-LEM-01** Dois lembretes por e-mail independentes, faturas do cartão e contas fixas, **desligados** até a pessoa ligar em Preferências. Valem em todos os planos. Todo e-mail traz o link para desligar. Sem SMTP no servidor a opção aparece desativada, com o motivo.
- **RN-LEM-02** **Fatura:** entra cartão de crédito ativo, com dia de vencimento e com lançamento datado dos últimos 60 dias em diante (parcela futura conta; cartão parado não gera aviso). Dia que o mês não tem vale o último dia. Se há fatura importada do mesmo cartão com vencimento a até 10 dias da data calculada, vale a data dela (a mais próxima). Não depende da convenção de competência (D-09).
- **RN-LEM-03** **Conta fixa:** entra recorrência ativa, do tipo despesa, vigente no mês do vencimento, em meio que não é cartão de crédito (essas vencem com a fatura). O dia é `dia_mes`, como na RN-REC-02. O app não sabe se a conta foi paga, e o texto não afirma que falta pagar.
- **RN-LEM-04** O aviso sai 3 dias antes, num e-mail só com tudo o que vence de hoje até daqui a 3 dias. Cada vencimento é avisado no máximo uma vez (`lembrete_enviado`, pela data do calendário), mesmo com duas instâncias da API ou reinício. Se o servidor de e-mail recusar as 3 tentativas, o aviso não se repete; três contas seguidas com falha interrompem a rodada, e as outras tentam na hora seguinte. O registro some depois de 90 dias.
- **RN-LEM-05** Envio das 8h às 20h no fuso da pessoa. Se a API ficou parada, o aviso sai depois, até o próprio dia do vencimento, nunca com atraso.
- **RN-LEM-06** Só conta `ATIVO`. Conta bloqueada ou com assinatura `CANCELADA` não recebe lembrete.
- **RN-LEM-07** O e-mail leva só o nome do cartão ou da conta fixa e a data: nunca valor, saldo ou estabelecimento. Log e `envio_email` não levam nome nem endereço; o log leva só o id do usuário e a quantidade.

## A receber (RN-ARE)

- **RN-ARE-01** Todo lançamento tem um responsável. Se o responsável não é o titular, o valor pertence a um terceiro.
- **RN-ARE-02** Saldo a receber de um responsável = despesas dele − estornos dele − acertos `RECEBIDO` + acertos `PAGO`.
- **RN-ARE-03** Saldo positivo significa que o responsável deve ao usuário. Negativo significa que o usuário deve ao responsável.
- **RN-ARE-04** Despesas de responsáveis não titulares ficam fora do saldo do mês e do 50/30/20 quando `incluir_terceiros_no_saldo = 0` (padrão).
- **RN-ARE-05** Acerto tem valor positivo, data e sentido (`RECEBIDO` ou `PAGO`). Acerto não é lançamento e não entra nos totais de consumo.

## Visão do mês (RN-MES)

- **RN-MES-01** Receitas do mês = soma de `RECEITA` da competência.
- **RN-MES-02** Fixos = lançamentos com `recorrencia_id` ou parcela. Variáveis = demais despesas.
- **RN-MES-03** Despesas do mês = soma de `DESPESA` (do titular, sem reserva, salvo configuração) − soma de `ESTORNO`.
- **RN-MES-04** Saldo do mês = receitas − despesas do mês − aportes à reserva.
- **RN-MES-05** Gasto por dia = despesas variáveis até hoje ÷ dias decorridos. Projeção = fixos do mês + gasto por dia × dias do mês. Para meses passados, usa o total real.
- **RN-MES-06** Fatura prevista de um cartão = soma, na competência, de despesas − estornos no meio de pagamento, de todos os responsáveis.
- **RN-MES-07** Disponível do mês = saldo do mês (RN-MES-04). No mês atual, dias restantes = dias do mês − dia de hoje + 1 (conta hoje). Disponível por dia = ⌊saldo ÷ dias restantes⌋ quando o saldo é positivo; com saldo ≤ 0 não há disponível por dia. O ritmo está acima do limite quando o gasto por dia (RN-MES-05) passa do disponível por dia, ou quando há gasto por dia e não há disponível por dia.
- **RN-MES-08** Limite diário de referência = ⌊(receitas − aportes − fixos) ÷ dias do mês⌋, mínimo 0; sem receita no mês não há limite. Gasto do dia = despesas variáveis − estornos com data naquele dia do mês civil da competência, com as mesmas exclusões de `variaveis_ate_hoje` (fixos/parcelas, pagas com a reserva, terceiros fora do saldo por RN-ARE-04). Um dia passado (ou hoje) fica "acima" quando o gasto do dia passa do limite, "dentro" quando há gasto até o limite, "sem gasto" quando o gasto é ≤ 0. Sem limite, o dia com gasto fica neutro.

## Modo 50/30/20 (RN-ORC)

- **RN-ORC-01** O modo é opcional. Desligado, as telas ocultam grupos, barras e menções ao 50/30/20.
- **RN-ORC-02** Cada categoria tem `grupo_orcamento` opcional: `NECESSIDADES`, `DESEJOS` ou `POUPANCA_DIVIDAS`.
- **RN-ORC-03** Limite do grupo = percentual do grupo × receitas do mês. Os percentuais somam 100.
- **RN-ORC-04** Consumo do grupo = despesas das categorias do grupo − estornos delas. O aporte à reserva conta em `POUPANCA_DIVIDAS`.
- **RN-ORC-05** Despesa sem categoria ou sem grupo conta em "Não classificado", fora dos três limites.
- **RN-ORC-06** Cores de alerta: abaixo de 80% do limite, neutro; de 80% a 100%, atenção; acima de 100%, excedido.
- **RN-ORC-07** Desligar o modo não apaga os grupos das categorias. Religar restaura a visão.

## Teto por categoria (RN-TET)

- **RN-TET-01** O recurso é opcional, nasce desligado e existe em todos os planos. Desligado, nenhuma tela nem o resumo do mês o menciona. Desligar não apaga os tetos; religar os traz de volta. A exportação dos dados (RF-CFG-02) leva os tetos gravados mesmo com o recurso desligado.
- **RN-TET-02** O teto é um valor em reais por categoria, de R$ 0,01 até o máximo de um lançamento.
- **RN-TET-03** Vale a partir da competência de hoje, no fuso do usuário, até a próxima definição. Meses passados mantêm o teto da época. Remover também é uma definição ("sem teto daqui em diante"), como na meta da reserva (RN-RES-06).
- **RN-TET-04** Consumo = despesas − estornos da categoria na competência, sem o que foi pago com a reserva e sem a parte de outras pessoas, salvo com "incluir terceiros no saldo" ligado. Lançamento dividido conta pela parte de cada responsável (RN-DIV-03). Por isso o número pode diferir de "Para onde foi", que mostra o total.
- **RN-TET-05** Situação pelas faixas da RN-ORC-06, sempre também em texto. Consumo negativo (mais estornos que despesas) conta como 0% de uso, e o valor aparece como é.
- **RN-TET-06** Categoria inativa mantém o teto, mas só aparece no mês em que teve lançamento que conta no consumo. Excluir a categoria apaga os tetos dela; ter teto não impede a exclusão.

## Fatura e conferência (RN-FAT)

- **RN-FAT-01** Existe no máximo uma fatura por usuário, meio de pagamento e competência. Reenviar um PDF novo para a mesma competência, com a fatura aberta, substitui os itens.
- **RN-FAT-02** O hash SHA-256 do PDF é único por usuário. PDF idêntico já importado é recusado com aviso.
- **RN-FAT-03** **Validação da extração.** A soma dos itens (créditos negativos) deve igualar o total da fatura. Se não igualar, a fatura é aceita com alerta e a diferença aparece no resumo.
- **RN-FAT-04** **Universo de comparação.** Os lançamentos candidatos pertencem ao mesmo meio de pagamento, ainda não vinculados a outro item, com competência igual à da fatura.
- **RN-FAT-05** **Regra A, conferido.** Valor igual (ao centavo) e diferença de data de até `tolerancia_dias` (padrão 2).
- **RN-FAT-06** **Regra B, provável.** Valor igual e diferença de data maior que `tolerancia_dias` e de até 10 dias. O app sugere o vínculo e o usuário confirma.
- **RN-FAT-07** **Regra C, divergente.** Diferença de data até a tolerância, similaridade de descrição ≥ 0,7 e valor diferente. A tela mostra a diferença em reais.
- **RN-FAT-08** **Parcelas.** Item com `n/N` casa com a parcela `n` do parcelamento de mesma descrição normalizada, sem considerar a data.
- **RN-FAT-09** **Ordem e unicidade.** O casamento é um para um. A avaliação segue A, parcelas, B, C. Em empate de candidatos, vence a menor diferença de data e depois a maior similaridade.
- **RN-FAT-10** **Duplicado.** Dois ou mais itens com mesma data, descrição e valor: o primeiro segue as regras e os demais ficam `DUPLICADO` até o usuário decidir.
- **RN-FAT-11** **Só na fatura.** Item sem candidato fica `SO_NA_FATURA`. O usuário cria o lançamento com um toque (valores pré-preenchidos) ou ignora.
- **RN-FAT-12** **Só no app.** Lançamento do cartão na competência sem item vinculado aparece na lista "Não apareceu na fatura". Isso pode indicar compra da fatura seguinte ou erro de digitação.
- **RN-FAT-13** **Itens especiais.** Linhas de pagamento de fatura e saldo anterior viram `PAGAMENTO` e ficam `IGNORADO` de forma automática. Juros, multa, IOF e anuidade viram `ENCARGO` ou `ANUIDADE` e sugerem criar despesa. Valores negativos de compra viram `ESTORNO` e casam com lançamentos `ESTORNO`.
- **RN-FAT-14** Confirmar um vínculo marca o lançamento como `conferido`.
- **RN-FAT-15** O usuário pode corrigir o lançamento a partir do item (ajustar valor ou data para o da fatura). O vínculo passa a `CONFERIDO`.
- **RN-FAT-16** Estados da fatura: `EM_CONFERENCIA` → `FECHADA`. Reabrir devolve a `EM_CONFERENCIA` e libera os lançamentos.
- **RN-FAT-17** Fechar exige zero itens `PENDENTE`, `PROVAVEL`, `DIVERGENTE`, `SO_NA_FATURA` e `DUPLICADO` sem decisão. Se o total lançado difere do total da fatura, a nota de fechamento é obrigatória.
- **RN-FAT-18** O app descarta o PDF depois da extração. Só `fatura` e `fatura_item` persistem.
- **RN-FAT-19** O fallback com LLM só roda com `usar_llm = 1` e confirmação do usuário a cada envio. O resultado passa pela mesma validação de RN-FAT-03.

## Importação da planilha (RN-IMP)

- **RN-IMP-01** A importação lê cada aba mensal e ignora abas de resumo e parâmetros.
- **RN-IMP-02** O mapeamento de Proprietário para meio e responsável é editado antes da gravação. Valores sem mapa ficam como pendências.
- **RN-IMP-03** Valores negativos viram `RECEITA` (salário, bolsa, férias, restituição) ou `ESTORNO` (reembolso, cashback), conforme palavras-chave editáveis.
- **RN-IMP-04** Linhas com valor "R$ -" ou vazias são ignoradas.
- **RN-IMP-05** Texto de data em português ("quinta-feira,6 de março de 2026") é convertido. Data inválida vai ao relatório.
- **RN-IMP-06** A chave de idempotência é o hash de (aba, data, estabelecimento, valor, ordem na aba). Reimportar não duplica.
- **RN-IMP-07** Linhas "FIXO" viram lançamentos comuns (sem recorrência). O usuário cria as recorrências depois com ajuda de sugestão.
- **RN-IMP-08** `pg` na coluna isPg vira `conferido = 1`.
- **RN-IMP-09** Observação "Tirado da reserva" vira `pago_com_reserva = 1`.
