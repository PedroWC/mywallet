import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Logger } from 'pino';
import type { ContextoAutenticado } from '../../application/contexto';
import { executarComObservacao } from '../../application/contexto-observacao';
import { ErroDeNegocio, naoEncontrado, type Relogio } from '../../shared-kernel';
import { ehViolacaoDeIntegridade } from '../postgres/erros-postgres';
import { aplicarCabecalhosSeguranca } from './cabecalhos';
import { responderErroInterno, responderProblema, responderProblemaHttp } from './problema';
import { requestId } from './request-id';
import { rotasSaude } from './saude';

export type VariaveisApp = {
  requestId: string;
  logger: Logger;
  relogio: Relogio;
  /** Preenchido pelo middleware `autenticar`. */
  contexto: ContextoAutenticado | undefined;
  /** Preenchido por `autenticarToken`: id do token de API da requisição (chave dos limites). */
  tokenApiId: number | undefined;
  /** Preenchido por `autenticarToken`: limites do dono do token (padrão do papel ou ajuste do admin). */
  limitesToken: { porMinuto: number; porDia: number } | undefined;
};
export type AppHono = Hono<{ Variables: VariaveisApp }>;
export type RotasV1 = AppHono;

export type DepsApp = {
  logger: Logger;
  prontidao: () => Promise<boolean>;
  relogio: Relogio;
  montarRotasV1?: (v1: RotasV1) => void;
};

export function criarApp(deps: DepsApp): AppHono {
  const app: AppHono = new Hono<{ Variables: VariaveisApp }>();

  app.use(requestId());
  app.use(aplicarCabecalhosSeguranca());
  app.use(async (c, next) => {
    const inicio = performance.now();
    const filho = deps.logger.child({ request_id: c.get('requestId') });
    c.set('logger', filho);
    c.set('relogio', deps.relogio);
    await executarComObservacao({ logger: () => c.get('logger') }, next);
    // Relê o logger: a autenticação o troca por um filho com `usuario_id` (O-01).
    c.get('logger').info(
      {
        metodo: c.req.method,
        rota: c.req.routePath,
        status: c.res.status,
        duracao_ms: Math.round(performance.now() - inicio),
      },
      'requisicao',
    );
  });

  // Dados de usuário (financeiros, sessões, CSV) nunca ficam em cache de navegador ou intermediário.
  // Definido ANTES do `next`: o Hono aplica o cabeçalho a toda resposta criada pelo contexto (rotas,
  // notFound e onError). Alterar `c.res.headers` depois do `next` quebrava respostas da API no navegador.
  app.use('/api/v1/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });

  app.route('/', rotasSaude(deps.prontidao) as unknown as AppHono);

  const v1: RotasV1 = new Hono<{ Variables: VariaveisApp }>();
  deps.montarRotasV1?.(v1);
  app.route('/api/v1', v1);

  app.notFound((c) => responderProblema(c, naoEncontrado()));
  app.onError((erro, c) => {
    const logger = c.get('logger') ?? deps.logger;
    if (erro instanceof ErroDeNegocio) {
      logger.warn({ code: erro.code, tipo: erro.tipo }, 'erro de negocio');
      return responderProblema(c, erro);
    }
    if (erro instanceof HTTPException && erro.status >= 400 && erro.status < 500) {
      logger.warn({ status: erro.status }, 'requisicao rejeitada');
      return responderProblemaHttp(c, erro.status);
    }
    // Rede de segurança (M-04): regra do banco que o domínio esqueceu. Nada do erro do banco vai na
    // resposta nem no log além do código e do nome da constraint (pode haver dado financeiro em `detail`).
    if (ehViolacaoDeIntegridade(erro)) {
      const { code, constraint } = erro as unknown as { code: string; constraint?: unknown };
      logger.warn(
        { sqlstate: code, constraint: typeof constraint === 'string' ? constraint : undefined },
        'violacao de integridade nao tratada',
      );
      return responderProblema(
        c,
        new ErroDeNegocio(
          'REGRA',
          'DADO_INCONSISTENTE',
          'Não foi possível salvar: algum dado não é aceito. Revise e tente de novo.',
        ),
      );
    }
    // Byte nulo (22021) ou número fora da faixa da coluna (22003): entrada inválida, não falha nossa.
    const sqlstate = (erro as { code?: unknown }).code;
    if (sqlstate === '22021' || sqlstate === '22003') {
      logger.warn({ sqlstate }, 'requisicao rejeitada');
      return responderProblemaHttp(c, 400);
    }
    logger.error({ err: erro }, 'erro nao tratado');
    return responderErroInterno(c);
  });
  return app;
}
