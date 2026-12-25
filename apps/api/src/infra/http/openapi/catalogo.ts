import { camposImportacaoFaturaSchema, mapeamentoPlanilhaSchema } from '@extrato/shared';
import type { z } from 'zod';

/** Upload `multipart/form-data`: o servidor lê o formulário à mão, sem validador zod na rota. */
export type Multipart = {
  /** Descrição do campo `arquivo`. */
  arquivo: string;
  /** Campos de texto validados por schema zod (entram como propriedades do formulário). */
  campos?: z.ZodType;
  /** Campos de texto extras; `schema` descreve o JSON que vai dentro do campo. */
  extras?: Record<string, { descricao: string; obrigatorio: boolean; schema?: z.ZodType }>;
};

export type EntradaCatalogo = {
  resumo: string;
  /** Detalhe que não cabe no resumo (cookies, efeitos colaterais, limites). */
  descricao?: string;
  /** Status de sucesso quando diferente de 200. */
  status?: 201 | 202 | 204;
  /** Aceita o cabeçalho `Idempotency-Key`: repetir a mesma chave devolve o resultado anterior (RNF-21). */
  idempotente?: true;
  multipart?: Multipart;
};

/**
 * Descrição humana de cada operação, por `MÉTODO caminho` (sem o prefixo `/api/v1`, com `:param`).
 * O que vem do código (caminho, parâmetros, corpo, query, exigência de login ou de ADMIN) o gerador
 * lê das rotas e dos schemas; aqui entra só o que o código não diz. Um teste garante que toda rota
 * registrada tem entrada neste catálogo e que nenhuma entrada ficou órfã.
 */
export const CATALOGO: Record<string, EntradaCatalogo> = {
  // Operação (fora de /api/v1)
  'GET /health': { resumo: 'Processo no ar (liveness)' },
  'GET /ready': { resumo: 'Banco de dados acessível (readiness)' },

  // Autenticação e conta
  'POST /auth/login': {
    resumo: 'Entra com e-mail e senha',
    descricao:
      'Devolve o access token no corpo e define o refresh token em cookie `HttpOnly`, `Secure`, `SameSite=Strict`. A 5ª falha seguida responde 401 e a 6ª, 423, com os segundos restantes do bloqueio.',
  },
  'POST /auth/refresh': {
    resumo: 'Renova a sessão com o cookie de refresh',
    descricao: 'O refresh token é rotativo; reutilizar um token já trocado revoga a família de sessões.',
  },
  'POST /erros-cliente': {
    resumo: 'Recebe o relato de uma falha do navegador (sem login)',
    descricao:
      'Rota pública e idempotente por `id`. Relato malformado é descartado com 204 para o cliente não reenviar. Limite de 8 KB e de 30 relatos por IP a cada 15 min. Não grava usuário nem IP.',
    status: 204,
  },
  'POST /auth/logout': { resumo: 'Encerra a sessão atual e limpa o cookie', status: 204 },
  'POST /auth/senha/esqueci': {
    resumo: 'Pede o link de redefinição de senha',
    descricao: 'Responde 202 com a mesma mensagem exista ou não a conta, para não revelar cadastros.',
    status: 202,
  },
  'GET /auth/senha/redefinir/:token': { resumo: 'Confere se o link de redefinição ainda vale', status: 204 },
  'POST /auth/senha/redefinir': { resumo: 'Define a nova senha a partir do link', status: 204 },
  'PUT /auth/senha': {
    resumo: 'Troca a própria senha',
    descricao: 'Encerra as outras sessões. A senha atual errada conta no bloqueio de login.',
    status: 204,
  },
  'GET /eu': { resumo: 'Dados da sessão atual (usuário e papel)' },
  'GET /eu/plano': {
    resumo: 'Plano, status, limites e uso do próprio usuário',
    descricao: 'Só as contagens e limites do dono do token (D-11); nunca valores financeiros.',
  },
  'POST /eu/plano/ampliacao': {
    resumo: 'Pede ao admin mais cota',
    descricao:
      'Registra o pedido na auditoria (recurso e mensagem opcionais); o admin atende em Plano e cota.',
    status: 204,
  },
  'GET /planos': {
    resumo: 'Planos à venda, dias de teste e dados de quem vende',
    descricao: 'Pública. Com a venda desligada (D-13), `planos` vem vazio e nenhum preço aparece.',
  },
  'GET /eu/cobrancas': {
    resumo: 'Histórico de cobranças do próprio usuário, da mais nova para a mais antiga',
    descricao: 'Paginado por `antesDe` (o `proximo` da resposta). A pendente traz o link para pagar.',
  },
  'POST /eu/assinatura/contratar': {
    resumo: 'Inicia a contratação e devolve o link do Mercado Pago',
    descricao:
      'Cartão renova sozinho e exige `emailPagador`; Pix vale um mês. O acesso só muda com o pagamento confirmado. Repetir o Pix devolve o mesmo link por 24 h. Recusas: `VENDA_INDISPONIVEL`, `ACEITE_OBRIGATORIO`, `CONTRATACAO_RECUSADA` (com `motivo`), `ASSINATURA_JA_ATIVA`, `GATEWAY_INDISPONIVEL`. Limite de 10 por hora.',
  },
  'POST /eu/assinatura/conferir': {
    resumo: 'Confere no Mercado Pago o pagamento pendente do próprio usuário',
    descricao: 'Usada na volta da página de pagamento. Limite de 60 por hora.',
  },
  'POST /eu/assinatura/cancelar': {
    resumo: 'Cancela a renovação; o acesso segue até o fim do período pago',
    descricao: 'Repetir não muda nada. O cancelamento no Mercado Pago é feito por uma fila.',
    status: 204,
  },
  'POST /eu/assinatura/desistir': {
    resumo: 'Desiste em até 7 dias do primeiro pagamento, com devolução total',
    descricao: 'Encerra na hora. Fora do prazo responde `DESISTENCIA_FORA_DO_PRAZO`.',
    status: 204,
  },
  'POST /webhooks/mercado-pago': {
    resumo: 'Recebe os avisos do Mercado Pago',
    descricao:
      'Sem sessão: exige o cabeçalho `x-signature` válido para o `data.id` da URL. O corpo não é lido; o estado vem de consulta à API.',
  },
  'POST /eu/cupom': {
    resumo: 'Aplica um cupom de dias grátis',
    descricao:
      'Um cupom por conta, só para quem nunca pagou (RN-TES-02). Qualquer recusa responde `CUPOM_INVALIDO`. Limite de 10 por hora.',
    status: 204,
  },
  'GET /eu/exportacao': {
    resumo: 'Exporta todos os dados do usuário em JSON',
    descricao: 'Limitado a 5 por hora.',
  },
  'POST /auth/conta/excluir': {
    resumo: 'Exclui a própria conta e todos os dados',
    descricao: 'Pede a senha de novo. Remove os dados financeiros e a conta numa única transação.',
    status: 204,
  },
  'GET /auth/sessoes': { resumo: 'Lista as sessões abertas do usuário' },
  'POST /auth/sessoes/encerrar-outras': { resumo: 'Encerra todas as sessões, menos a atual' },
  'DELETE /auth/sessoes/:id': { resumo: 'Encerra uma sessão', status: 204 },

  // Tokens de API (só com sessão de pessoa; o token de API nunca gere tokens)
  'POST /tokens-api': {
    resumo: 'Cria um token de API para um agente externo',
    descricao:
      'O `token` (`ext_...`) aparece só nesta resposta; guarde-o. Validade obrigatória de 1 a 365 dias e escopos: `lancamentos:criar`, `cadastros:ler`. Vale apenas nas rotas de `/agente`.',
    status: 201,
  },
  'GET /tokens-api': { resumo: 'Lista os tokens de API do usuário (sem o token nem o hash)' },
  'DELETE /tokens-api/:id': { resumo: 'Revoga um token de API (vale na hora)', status: 204 },

  // Agente externo (autenticado por token de API, não por sessão)
  'POST /agente/lancamentos': {
    resumo: 'Cria um lançamento pelo token de API',
    descricao:
      'Mesmas regras e corpo de `POST /lancamentos` (competência, duplicidade, idempotência), com `origem = AGENTE`. Autenticação: `Authorization: Bearer ext_...` com escopo `lancamentos:criar`. Até 20 por minuto e 300 por dia, por token.',
    status: 201,
    idempotente: true,
  },
  'GET /agente/cadastros': {
    resumo: 'Lista meios, responsáveis e categorias ativos, e os padrões do formulário',
    descricao: 'Autenticação: `Authorization: Bearer ext_...` com escopo `cadastros:ler`.',
  },

  // Convites
  'GET /convites/:token': { resumo: 'Consulta um convite pelo link' },
  'POST /convites/:token/aceitar': {
    resumo: 'Aceita o convite e cria a conta',
    descricao: 'Cria o titular, a "Conta própria" e as categorias sugeridas, e já abre a sessão.',
    status: 201,
  },

  // Cadastro público controlado (T2-O6)
  'GET /cadastro/estado': {
    resumo: 'Modo efetivo do cadastro, chave pública do hCaptcha e versões dos termos',
  },
  'POST /cadastro/lista-de-espera': {
    resumo: 'Entra na lista de espera',
    descricao:
      'Só no modo efetivo `LISTA_DE_ESPERA` (`CADASTRO_FECHADO`). Exige o aceite da versão vigente da privacidade (`ACEITE_OBRIGATORIO`) e hCaptcha válido (`CAPTCHA_INVALIDO`). A resposta é igual para e-mail novo ou repetido.',
    status: 202,
  },
  'POST /cadastro/solicitar': {
    resumo: 'Pede o cadastro e recebe por e-mail o link de confirmação',
    descricao:
      'Só no modo efetivo `ABERTO`. Mesmas barreiras da lista de espera, com o aceite dos dois textos. A resposta é igual exista ou não conta com o e-mail. Limites: 5 por hora por IP, 3 por dia por e-mail e, por hora, 3 por domínio ou 60 por provedor público.',
    status: 202,
  },
  'GET /cadastro/confirmar/:token': { resumo: 'E-mail do pedido de cadastro, para quem tem o link' },
  'POST /cadastro/confirmar': {
    resumo: 'Confirma o e-mail, define nome e senha, cria a conta e abre a sessão',
    descricao:
      'Link de uso único, válido por 24 h (`TOKEN_INVALIDO`). Com o cadastro fechado ou o teto cheio responde `CADASTRO_FECHADO` sem gastar o link.',
    status: 201,
  },
  'GET /termos': { resumo: 'Termos de uso vigentes (404 enquanto não houver)' },
  'GET /privacidade': { resumo: 'Política de privacidade vigente (404 enquanto não houver)' },
  'POST /eu/termos/aceitar': {
    resumo: 'Aceita a versão vigente dos termos e da privacidade',
    descricao:
      'Versão diferente da vigente responde `ACEITE_OBRIGATORIO`. Guarda tipo, versão e data, sem IP.',
    status: 204,
  },

  // Administração (só dados de conta; nunca dados financeiros)
  'GET /admin/usuarios': { resumo: 'Lista os usuários' },
  'POST /admin/usuarios/:id/bloquear': { resumo: 'Bloqueia um usuário' },
  'POST /admin/usuarios/:id/desbloquear': { resumo: 'Desbloqueia um usuário' },
  'PUT /admin/usuarios/:id/papel': { resumo: 'Altera o papel (ADMIN, SUPORTE, FINANCEIRO ou USER)' },
  'PUT /admin/usuarios/:id/limites-token': {
    resumo: 'Ajusta os limites do token de API do usuário',
    descricao:
      'Padrão por papel: administrador 100 por minuto e 1000 por dia; os outros, 20 por minuto e 300 por dia. `null` num campo volta ao padrão do papel.',
  },
  'GET /admin/planos': { resumo: 'Lista o catálogo de planos e seus limites' },
  'PUT /admin/planos/:id': {
    resumo: 'Edita nome, situação e limites de um plano (com motivo)',
    descricao:
      'Vale na próxima requisição, sem deploy. `motivo` é obrigatório (`MOTIVO_OBRIGATORIO`) e a mudança fica na auditoria. O plano padrão não pode ser desativado nem desmarcado sem outro assumir.',
  },
  'PUT /admin/usuarios/:id/assinatura': {
    resumo: 'Altera plano, cota extra, cortesia e status da assinatura de um usuário',
    descricao:
      'Exige `motivo`. Cortesia exige `cortesia.ate` no futuro (`CORTESIA_SEM_FIM`) e volta ao plano de antes depois da data. Não expõe dado financeiro (D-11).',
    status: 204,
  },
  'POST /admin/usuarios/:id/excluir': {
    resumo: 'Exclui um usuário e os dados dele',
    descricao: 'Exige a confirmação do e-mail do usuário. Recusa excluir o último administrador.',
    status: 204,
  },
  'POST /admin/usuarios/:id/link-redefinicao': {
    resumo: 'Gera um link de redefinição de senha (vale 1 hora)',
    status: 201,
  },
  'GET /admin/cadastro': { resumo: 'Modo do cadastro público, teto de contas e o que falta para abrir' },
  'PUT /admin/cadastro': {
    resumo: 'Muda o modo do cadastro público e o teto de contas',
    descricao:
      'Vale na próxima requisição. Sem as pré-condições responde `ABERTURA_BLOQUEADA`, com `faltas` (D-12).',
  },
  'GET /admin/cobranca': { resumo: 'Venda ligada, teste, carência e o que falta para vender (D-13)' },
  'PUT /admin/cobranca': {
    resumo: 'Liga ou desliga a venda e define teste e carência',
    descricao: 'Ligar sem todas as condições da D-13 responde `VENDA_INDISPONIVEL`, com a lista em `faltas`.',
  },
  'GET /admin/cobrancas': {
    resumo: 'Cobranças do serviço, com filtro por usuário e situação',
    descricao: 'Só plano, valor, meio e situação (D-13): nunca as finanças da pessoa.',
  },
  'POST /admin/usuarios/:id/pagamentos': {
    resumo: 'Registra um pagamento recebido por fora e estende o plano por um mês',
    descricao:
      'Exige `Idempotency-Key` em formato UUID: repetir devolve o mesmo registro; com outros dados responde `IDEMPOTENCIA_CONFLITO`.',
    status: 201,
    idempotente: true,
  },
  'GET /admin/cupons': { resumo: 'Lista os cupons e quantas vezes foram usados' },
  'POST /admin/cupons': { resumo: 'Cria um cupom de dias grátis', status: 201 },
  'PATCH /admin/cupons/:id': { resumo: 'Ativa ou desativa um cupom' },
  'GET /admin/lista-de-espera': { resumo: 'Quem aguarda na lista de espera, do mais antigo ao mais novo' },
  'POST /admin/lista-de-espera/liberar': {
    resumo: 'Libera e-mails da lista de espera (até 50) e cria os convites',
    status: 201,
  },
  'GET /admin/convites': { resumo: 'Lista os convites' },
  'POST /admin/convites': { resumo: 'Cria um convite', status: 201 },
  'POST /admin/convites/:id/revogar': { resumo: 'Revoga um convite pendente' },
  'POST /admin/convites/:id/reemitir': { resumo: 'Reemite um convite', status: 201 },
  'GET /admin/painel': {
    resumo: 'Painel operacional do administrador',
    descricao:
      'Só agregados: usuários e convites por situação, importações e erros do navegador por dia (30 dias), erros agrupados e pontos de atenção. Nenhum dado financeiro nem de pessoa (D-04). Com `dia`, os grupos de erro são só daquele dia.',
  },
  'GET /admin/metricas': {
    resumo: 'Cadastros, ativação, conversão do teste, cancelamentos e receita por mês',
    descricao:
      'Só contagens e valores do serviço (RN-MET): nenhum nome, e-mail, id nem dado financeiro de pessoa. `meses` de 1 a 24 (padrão 6); fora disso responde 422 `ENTRADA_INVALIDA`. O último mês é parcial. Proporção com `de` igual a zero não tem percentual.',
  },
  'GET /admin/auditoria': { resumo: 'Lista a auditoria de ações de conta e segurança' },

  // Cadastros
  'GET /meios-pagamento': { resumo: 'Lista os meios de pagamento' },
  'POST /meios-pagamento': { resumo: 'Cria um meio de pagamento', status: 201 },
  'PUT /meios-pagamento/:id': { resumo: 'Atualiza um meio de pagamento' },
  'POST /meios-pagamento/:id/inativar': { resumo: 'Inativa um meio de pagamento' },
  'POST /meios-pagamento/:id/reativar': { resumo: 'Reativa um meio de pagamento' },
  'DELETE /meios-pagamento/:id': {
    resumo: 'Exclui um meio de pagamento',
    descricao: 'Recusa com CADASTRO_EM_USO se houver lançamentos.',
    status: 204,
  },
  'GET /responsaveis': { resumo: 'Lista os responsáveis' },
  'POST /responsaveis': { resumo: 'Cria um responsável', status: 201 },
  'PUT /responsaveis/:id': { resumo: 'Atualiza um responsável' },
  'POST /responsaveis/:id/inativar': { resumo: 'Inativa um responsável' },
  'POST /responsaveis/:id/reativar': { resumo: 'Reativa um responsável' },
  'DELETE /responsaveis/:id': {
    resumo: 'Exclui um responsável',
    descricao: 'Recusa com CADASTRO_EM_USO se houver lançamentos; o titular é protegido.',
    status: 204,
  },
  'GET /categorias': { resumo: 'Lista as categorias' },
  'POST /categorias': { resumo: 'Cria uma categoria', status: 201 },
  'PUT /categorias/:id': { resumo: 'Atualiza uma categoria' },
  'POST /categorias/:id/inativar': { resumo: 'Inativa uma categoria' },
  'POST /categorias/:id/reativar': { resumo: 'Reativa uma categoria' },
  'DELETE /categorias/:id': {
    resumo: 'Exclui uma categoria',
    descricao: 'Recusa com CADASTRO_EM_USO se houver lançamentos.',
    status: 204,
  },
  'GET /veiculos': { resumo: 'Lista os veículos' },
  'POST /veiculos': { resumo: 'Cria um veículo', status: 201 },
  'PUT /veiculos/:id': { resumo: 'Atualiza um veículo' },
  'POST /veiculos/:id/inativar': { resumo: 'Inativa um veículo' },
  'POST /veiculos/:id/reativar': { resumo: 'Reativa um veículo' },
  'DELETE /veiculos/:id': {
    resumo: 'Exclui um veículo',
    descricao: 'Recusa com CADASTRO_EM_USO se houver abastecimento; inative em vez de excluir.',
    status: 204,
  },
  'GET /veiculos/:id/estatisticas': {
    resumo: 'Estatísticas de um veículo por período',
    descricao:
      'Consumo (km/l ponderado entre tanques cheios), km rodados, gasto, preço médio do litro e custo por km, por mês, trimestre ou ano. Usa a data do abastecimento, não a competência. Valores em inteiros (centavos, milésimos, mililitros, km/l × 100); consumo nulo = dados insuficientes.',
  },
  'GET /preferencias': { resumo: 'Consulta as preferências (fuso, tolerância, modo 50/30/20)' },
  'PUT /preferencias': { resumo: 'Atualiza as preferências' },

  // Lançamentos
  'POST /lancamentos': {
    resumo: 'Cria um lançamento',
    descricao:
      'A competência é calculada pelo fechamento do cartão. Valores em centavos inteiros. Recusa possível duplicidade (POSSIVEL_DUPLICIDADE) até o cliente confirmar.',
    status: 201,
    idempotente: true,
  },
  'GET /lancamentos': { resumo: 'Lista os lançamentos de um mês, com filtros' },
  'GET /lancamentos/sugestoes': { resumo: 'Sugere descrições a partir do histórico' },
  'GET /lancamentos/exportar': { resumo: 'Exporta o mês em CSV' },
  'GET /lancamentos/padroes': { resumo: 'Valores padrão do formulário de lançamento rápido' },
  'PUT /lancamentos/lote': { resumo: 'Edita vários lançamentos de uma vez' },
  'GET /lancamentos/:id': { resumo: 'Detalha um lançamento' },
  'PUT /lancamentos/:id': { resumo: 'Atualiza um lançamento' },
  'PUT /lancamentos/:id/categoria': { resumo: 'Classifica um lançamento em uma categoria' },
  'PUT /lancamentos/:id/competencia': { resumo: 'Move um lançamento para outra competência' },
  'DELETE /lancamentos/:id': { resumo: 'Exclui um lançamento', status: 204 },
  'POST /lancamentos/:id/restaurar': {
    resumo: 'Desfaz a exclusão de um lançamento',
    descricao:
      'Vale por 10 minutos depois da exclusão. Devolve o lançamento com o mesmo id, não conferido. Repetir devolve o lançamento atual. Fora do prazo responde 409 RESTAURACAO_EXPIRADA; se algo de que ele depende sumiu ou o lugar foi ocupado, 409 RESTAURACAO_INDISPONIVEL.',
  },

  // Etiquetas (#8)
  'GET /etiquetas': { resumo: 'Lista as etiquetas com quantidade de lançamentos e total do evento' },
  'POST /etiquetas': { resumo: 'Cria uma etiqueta', status: 201 },
  'PATCH /etiquetas/:id': { resumo: 'Renomeia uma etiqueta' },
  'DELETE /etiquetas/:id': {
    resumo: 'Exclui uma etiqueta (só os vínculos; os lançamentos ficam)',
    status: 204,
  },

  // Fixos (recorrências)
  'GET /recorrencias': { resumo: 'Lista os lançamentos fixos' },
  'POST /recorrencias': { resumo: 'Cria um lançamento fixo', status: 201 },
  'GET /recorrencias/geracao': { resumo: 'Prévia do que a geração do mês criaria' },
  'POST /recorrencias/geracao': {
    resumo: 'Gera os lançamentos fixos do mês',
    descricao: 'A chave (recorrência, competência) é única: gerar de novo não duplica (RN-REC-01).',
  },
  'PUT /recorrencias/:id': { resumo: 'Atualiza um lançamento fixo' },
  'POST /recorrencias/:id/pausar': { resumo: 'Pausa um fixo; os já gerados não mudam', status: 204 },
  'POST /recorrencias/:id/retomar': { resumo: 'Retoma um fixo pausado', status: 204 },
  'POST /recorrencias/:id/encerrar': { resumo: 'Encerra um fixo (define a competência final)', status: 204 },
  'DELETE /recorrencias/:id': { resumo: 'Exclui um lançamento fixo', status: 204 },

  // Parcelas
  'GET /parcelamentos': { resumo: 'Lista as compras parceladas' },
  'GET /parcelamentos/a-vencer': { resumo: 'Parcelas a vencer nos próximos meses' },
  'POST /parcelamentos/previa': { resumo: 'Prévia das parcelas, sem gravar' },
  'POST /parcelamentos': {
    resumo: 'Cria uma compra parcelada e todas as parcelas de uma vez',
    status: 201,
    idempotente: true,
  },
  'GET /parcelamentos/:id': { resumo: 'Detalha uma compra parcelada e suas parcelas' },
  'PUT /parcelamentos/:id': { resumo: 'Atualiza uma compra parcelada' },
  'POST /parcelamentos/:id/cancelar': {
    resumo: 'Cancela a compra parcelada',
    descricao: 'Remove as parcelas futuras ainda não conferidas; as já conferidas permanecem (RN-PAR-03).',
  },

  // A receber
  'GET /a-receber': { resumo: 'Quanto cada responsável deve' },
  'GET /a-receber/:responsavelId': { resumo: 'Detalha o que um responsável deve, com os acertos' },
  'POST /a-receber/:responsavelId/acertos': {
    resumo: 'Registra um acerto (recebido ou pago)',
    status: 201,
    idempotente: true,
  },
  'DELETE /a-receber/acertos/:id': { resumo: 'Exclui um acerto', status: 204 },

  // Orçamento
  'GET /mes/resumo': { resumo: 'Resumo do mês: receitas, despesas, saldo, categorias e comparação' },
  'GET /reserva': { resumo: 'Saldo da reserva, meta e evolução de 12 meses' },
  'PUT /reserva/meta': { resumo: 'Define a meta da reserva (valor ou percentual da receita)' },
  'GET /tetos': { resumo: 'Categorias ativas com o teto mensal vigente hoje' },
  'PUT /tetos/:categoriaId': {
    resumo: 'Define ou remove (`null`) o teto mensal de uma categoria',
    descricao: 'Vale a partir do mês atual até a próxima definição; meses passados não mudam (RN-TET-03).',
  },
  'GET /recorrencias/sugestoes': {
    resumo: 'Despesas que se repetem (sugestão de fixo) e fixos que subiram de valor',
  },
  'GET /projecao': { resumo: 'Projeção dos próximos meses: parcelas, fixos e sobra (estimativa)' },
  'GET /relatorios/anual': { resumo: 'Relatório anual mês a mês' },
  'GET /relatorios/anual/categorias': { resumo: 'Consumo por categoria em cada mês do ano, com variação' },

  // Importação de planilha
  'POST /importacoes/planilha/previa': {
    resumo: 'Prévia da importação da planilha antiga (.xlsx), sem gravar',
    descricao: 'O arquivo é lido só em memória (até 5 MB).',
    multipart: {
      arquivo: 'Planilha `.xlsx` (até 5 MB)',
      extras: {
        mapeamento: {
          descricao: 'Mapeamento em JSON; sem ele vale o padrão.',
          obrigatorio: false,
          schema: mapeamentoPlanilhaSchema,
        },
      },
    },
  },
  'POST /importacoes/planilha': {
    resumo: 'Importa a planilha antiga (.xlsx) sem duplicar ao reimportar',
    multipart: {
      arquivo: 'Planilha `.xlsx` (até 5 MB)',
      extras: {
        mapeamento: {
          descricao: 'Mapeamento em JSON.',
          obrigatorio: true,
          schema: mapeamentoPlanilhaSchema,
        },
      },
    },
    status: 201,
  },

  // Faturas
  'POST /faturas/importar': {
    resumo: 'Importa o PDF da fatura e devolve a conferência',
    descricao:
      'O PDF (até 10 MB) é processado em memória e descartado; nem o arquivo nem a senha vão ao log.',
    multipart: { arquivo: 'PDF da fatura (até 10 MB)', campos: camposImportacaoFaturaSchema },
    status: 201,
  },
  'GET /faturas': { resumo: 'Lista as faturas importadas' },
  'GET /faturas/:id': { resumo: 'Abre a conferência de uma fatura' },
  'GET /faturas/:id/itens/:itemId/candidatos': { resumo: 'Lançamentos candidatos para casar com um item' },
  'PATCH /faturas/:id/itens/:itemId': {
    resumo: 'Aplica uma ação a um item da fatura',
    descricao: 'Ações: CONFIRMAR, VINCULAR, CRIAR_LANCAMENTO, AJUSTAR, IGNORAR e DESFAZER.',
  },
  'POST /faturas/:id/reprocessar': { resumo: 'Refaz o casamento dos itens pendentes' },
  'POST /faturas/:id/fechar': { resumo: 'Fecha a conferência da fatura' },
  'POST /faturas/:id/reabrir': { resumo: 'Reabre uma fatura fechada' },
  'DELETE /faturas/:id': { resumo: 'Exclui a fatura importada', status: 204 },
};
