# Estatísticas do veículo (funcionalidade 8): três opções

Protótipos de [`spec-estatisticas-veiculo.md`](../../spec-estatisticas-veiculo.md) (§5 e §7) para as três telas da funcionalidade:

1. **Cadastro de veículos**, em Mais › Cadastros, numa aba nova "Veículos": nome, combustível padrão, inativar e excluir.
2. **Bloco "Abastecimento"** no formulário de lançamento. Aparece em despesa à vista na categoria marcada como combustível.
3. **Tela "Veículo"**, em Mais › Planejamento: totais do período, gráfico por mês e lista de abastecimentos com o consumo de cada trecho.

Cada arquivo abre direto no navegador, sem build. O botão "Controles do protótipo" fica no canto inferior esquerdo e alterna:

- a tela: Veículo, Novo lançamento, Cadastros › Veículos ou Mais;
- a viewport: celular de 390 px, computador de 1280 px com o trilho do ADR-17, ou a janela inteira;
- o estado dos dados: com dados, carregando, vazio ou erro;
- quantos veículos existem: nenhum, um, ou dois mais um inativo;
- o preenchimento do bloco de abastecimento: em branco, preenchido ou com km incoerente;
- o tema: claro, escuro ou o do sistema.

Os mesmos ajustes funcionam pela URL, por exemplo `opcao-b.html?tela=form&vp=computador&tema=escuro&frota=1`. O protótipo é vivo: um abastecimento salvo entra nas estatísticas, e excluir um veículo com histórico devolve o 409 com a oferta de inativar. Com a Fazer 250 aparece "dados insuficientes". O Palio em "3 meses" mostra o período vazio.

## O que vale para as três

- **Tokens.** Só os de `docs/10-design-system.md`: nenhuma cor nova, nenhuma sombra fora da barra inferior, nenhum gradiente. Números em JetBrains Mono com algarismos tabulares, sinal de menos U+2212.
- **Contas em inteiros**, como manda a spec §4 e §5: centavos, milésimos de real, mililitros e km. Os litros saem de `round(valor × 10000 ÷ preço)`. O consumo do período é Σkm ÷ Σlitros dos trechos, uma média ponderada, e cada trecho conta no mês do tanque cheio que o fecha. Só a exibição vira decimal.
- **"Um número manda".** Na tela Veículo é o consumo médio (km/l), com o tamanho da amostra logo abaixo. Sem trecho fechado no período, aparece "Dados insuficientes", nunca zero. Com um trecho só, o valor vem com o aviso "ainda não é uma média".
- **Regras de §7.** A primeira opção do veículo é "Nenhum (não contar nas estatísticas)". Ela é o padrão com nenhum ou com mais de um veículo; com um veículo só, o padrão é ele. Escolhido o veículo, km e preço do litro passam a ser obrigatórios e o tanque cheio vem ligado. Litros e combustível ficam recolhidos. O último km aparece só como referência, sem preencher o campo. Em compra parcelada o bloco some e um aviso explica o motivo (RN-VEI-03).
- **Odômetro incoerente** (`422 ODOMETRO_INCOERENTE`): o erro aparece no campo de km e cita o km e a data do abastecimento anterior. Sem rede ele segue a fila (Q-4 continua em aberto).
- **Categoria de combustível** (P-3): na aba Categorias, a categoria ganha a caixa "Categoria de combustível" e a etiqueta correspondente.
- **No computador** o formulário abre no painel à direita (padrão da opção B do 9a). No celular ele continua na folha inferior.
- **Estados** carregando (esqueleto no formato da tela), vazio (com a próxima ação), erro (com "Tentar de novo"), sem veículo cadastrado ("Cadastrar veículo") e intervalo de datas invertido.
- **Gráfico** em SVG, sem biblioteca. Mês com um trecho só tem forma vazada, não só outra cor. Mês sem dado mostra "—". "Ver dados do gráfico" abre a tabela com os mesmos números.

**Verificação feita.** As três opções foram abertas no Chromium com o Playwright em 390, 1280 e 320 px, nos temas claro e escuro e nos estados com dados, carregando, vazio, erro, sem veículo e km incoerente. O axe (WCAG 2.2 AA) não acusou nenhuma violação em nenhum desses cenários. Nada rolou na horizontal em 320 px e não houve erro de console. Vinte fluxos interativos também passaram:

- excluir com 409 e inativar;
- nome repetido;
- validar e salvar o abastecimento;
- trocar a categoria e parcelar;
- dados insuficientes;
- período vazio;
- painel do mês e Esc devolvendo o foco;
- fichas pelo teclado;
- etapa da C;
- "Ver estatísticas" a partir do cadastro.

## A. Painel de indicadores ([opcao-a.html](opcao-a.html))

A mais fiel aos moldes atuais.

- **Cadastro:** a aba Veículos é idêntica às outras (`ListaCadastro`). O formulário inline traz nome e um select de combustível padrão.
- **Bloco no formulário:** grupo de campos logo depois da Categoria, com select de veículo, km e preço lado a lado (o preço vem preenchido com o do último abastecimento), a caixa "Tanque cheio" e "Litros e combustível" recolhido.
- **Tela Veículo:** herói do consumo, quatro indicadores em superfícies, gráfico de barras do consumo por mês e lista agrupada por mês. No computador, o herói e os indicadores ficam numa faixa, com o gráfico e a lista lado a lado.

**Prós**
- É a de menor custo: reaproveita `ListaCadastro`, `CampoSelect`, `CampoTexto`, `Segmentado`, `EstadoConsulta` e `Secao` sem componente novo além do gráfico.
- A tela inteira cabe numa olhada no computador: todos os totais à vista, o gráfico e a lista ao lado.

**Contras**
- Só o consumo tem série. Km, gasto e preço não têm gráfico.
- No celular, os quatro indicadores com o mesmo peso competem com o herói, e o segmentado de quatro períodos fica apertado em 320 px.
- O select de veículo custa dois toques. O preço preenchido sozinho pode ser salvo sem conferir.

## B. Métrica em foco ([opcao-b.html](opcao-b.html))

**Tela Veículo:** os veículos aparecem em pílulas e o período num select. As cinco fichas de indicador funcionam como abas: a escolhida vira o herói e o gráfico de barras.

- **Clicar num mês**, no computador, abre o painel à direita com os totais do mês e os abastecimentos dele, o mesmo comportamento do dia clicável do 9a. No celular, o clique filtra a lista abaixo.
- **Cadastro:** lista em grupo, com odômetro e último abastecimento. O editor abre no painel (computador) ou embaixo da linha (celular), e o combustível é escolhido em pílulas.
- **Bloco no formulário:** veículo em pílulas, com "Nenhum (não contar nas estatísticas)" em primeiro. O tanque usa o segmentado Cheio | Parcial. A sugestão "Usar R$ 6,190 do último" fica a um toque. Uma linha viva mostra "≈ 40,388 L de gasolina · 413 km desde o último".

**Prós**
- Cumpre o "um número manda" sem esconder os outros indicadores, e todos os cinco ganham série mensal com o mesmo gráfico.
- O painel de detalhe repete o padrão escolhido para o computador (ADR-17), então quem já usa o Mês reconhece a interação.
- O formulário é o mais rápido no celular: escolher o veículo custa um toque. O preço nunca é gravado sem uma ação do usuário, e a linha de litros e km rodados pega erro de digitação antes do envio.

**Contras**
- Mais componentes novos: a ficha-aba, o gráfico com colunas clicáveis e as pílulas de rádio.
- Pílulas não escalam: com mais de quatro veículos, o seletor precisaria voltar a ser um select.
- No celular, três das cinco fichas ficam fora da tela, num carrossel. Em 320 px o gráfico rola na horizontal para manter alvos de 26 px.
- O preço sem preenchimento automático custa um toque a mais. O editor de cadastro no painel é um padrão novo nos Cadastros.

## C. Diário de bordo ([opcao-c.html](opcao-c.html))

- **Tela Veículo:** herói do consumo, uma frase de leitura no estilo da tela Mês ("De jan/26 a dez/26, o Civic rodou 9.437 km e gastou R$ 4.884,03…") e um gráfico de linha com a média. A lista vira uma linha do tempo: nó cheio para tanque cheio, nó vazado para parcial. Cada trecho mostra a conta "462 km ÷ 40,49 L = 11,41 km/l". No computador, o resumo fica fixo à esquerda e o diário rola à direita.
- **Cadastro:** cartões com odômetro e consumo dos últimos três meses, "Ver estatísticas" e um cartão "Adicionar veículo".
- **Bloco no formulário:** uma linha-resumo ("Abastecimento · Nenhum veículo · não conta nas estatísticas") abre uma etapa própria. Nela ficam a lista de veículos com o último km de cada um, o km em fonte grande, o preço preenchido, o interruptor de tanque cheio e o botão "Concluir".

**Prós**
- É a que melhor explica a regra: a conta do trecho e as notas ("Parcial: os litros entram no próximo trecho") deixam claros "dados insuficientes" e parciais sem texto de ajuda.
- O formulário rápido continua curto para quem não acompanha veículo.
- Os cartões já mostram o odômetro atual.

**Contras**
- Quem acompanha o veículo ganha uma etapa a mais em todo abastecimento: abrir, preencher e concluir. Um erro de km fica escondido atrás do resumo até a etapa abrir, o que já acontece sozinho ao salvar.
- A linha não parte do zero e exagera a variação entre os meses. A linha do tempo é a lista mais longa.
- Os cartões fogem do molde dos outros cadastros e pedem estatística por veículo na listagem, com custo de API.

## Recomendação

**B**, com o cadastro da **A**.

- **Tela e formulário da B.** A tela B é a única que dá série a todos os indicadores mantendo um herói só. O mês clicável repete o painel de detalhe já aprovado para o computador. No formulário, as pílulas e a sugestão de preço explícita deixam o abastecimento no celular em poucos toques, sem gravar preço que não foi conferido.
- **Cadastro da A.** O cadastro de veículos é raro (poucos veículos, mexidos quase nunca). Usar o `ListaCadastro` sem mudança mantém o molde e corta custo da fatia F1.
- **Ideia da C.** Vale aproveitar a conta do trecho ("462 km ÷ 40,49 L = 11,41 km/l") como linha de detalhe no painel do mês da B: ela explica o consumo sem pesar a lista.

Se o prazo apertar, a **A** inteira é o caminho seguro e evolui para a B sem retrabalho de dados: o contrato `{ totais, serie[], segmentos[] }` é o mesmo.

## Tokens novos (só de layout, nenhuma cor)

| Token | Valor | Uso |
|---|---|---|
| `--painel` | 420 px | Largura do painel à direita no computador (o 9a propôs 400 px, e 440 px a partir de 1440 px; alinhar na implementação) |
| `--raio-folha` | 28 px | Já existe no app como `rounded-t-[28px]` na folha; só ganhou nome |

## Pendências

- [A CONFIRMAR] O item de navegação da tela Veículo. Os protótipos o põem em Mais › Planejamento, com a etiqueta "Novo"; a spec §7 deixa o local em aberto.
- [A CONFIRMAR] O preço do litro: preenchido com o do último abastecimento (A e C) ou oferecido num toque (B)? A spec diz apenas que o app "sugere".
- [A CONFIRMAR] O mês com um trecho só aparece vazado no gráfico. Com abastecimento quinzenal, isso vale para quase metade dos meses: decidir se a distinção ajuda ou só polui.
- [A CONFIRMAR] O critério de "dados insuficientes". Os protótipos o aplicam com zero trechos no período e mostram o valor com aviso quando há um trecho só (spec §5, RN-VEI-07).
- [A CONFIRMAR] Com a quarta aba, as abas de Cadastros passam da largura de 390 px e rolam na horizontal. O protótipo traz a aba escolhida para a vista.
- Q-2 (trocar a categoria de um lançamento que já tem abastecimento), Q-3 (carro flex) e Q-4 (bloquear ou só avisar sobre o odômetro) seguem em aberto. Os protótipos assumem bloquear com erro no campo (Q-4) e atribuir o consumo do trecho ao combustível do abastecimento que o fecha (Q-3).
- Fora destes protótipos:
  - o bloco de abastecimento na folha do lançamento (S-07);
  - o agrupamento trimestral e anual (fatia F4);
  - a ação "Completar abastecimento" (F5);
  - o teclado de valor (`TecladoValor`), indicado só por uma nota no fim do formulário.
- As fontes vêm do Google Fonts só nos protótipos; o app continua com as fontes hospedadas por ele mesmo.
