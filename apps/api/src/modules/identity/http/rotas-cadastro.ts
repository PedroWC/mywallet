import {
  aceitarTermosSchema,
  type CadastroPendenteDto,
  confirmarCadastroSchema,
  type EstadoCadastroDto,
  entrarNaListaDeEsperaSchema,
  type RespostaGenericaDto,
  solicitarCadastroSchema,
  type TextoLegalDto,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado } from '../../../shared-kernel';
import type { AceitarTermos } from '../application/aceitar-termos';
import type {
  ConfirmarCadastro,
  ConsultarCadastroPendente,
  SolicitarCadastro,
} from '../application/cadastro-publico';
import type { ConsultarEstadoCadastro } from '../application/estado-do-cadastro';
import type { EntrarNaListaDeEspera } from '../application/lista-de-espera';
import type { TextoLegal, TextosLegais } from '../domain/cadastro';
import { type ContextoHttp, contextoDaRequisicao, responderResultado, userAgentDe } from './contexto-http';
import { responderSessao } from './rotas-auth';

export type DepsRotasCadastro = {
  estado: Pick<ConsultarEstadoCadastro<unknown>, 'rodar'>;
  entrarNaLista: Pick<EntrarNaListaDeEspera<unknown>, 'rodar'>;
  solicitar: Pick<SolicitarCadastro<unknown>, 'rodar'>;
  consultarPendente: Pick<ConsultarCadastroPendente<unknown>, 'rodar'>;
  confirmar: Pick<ConfirmarCadastro<unknown>, 'rodar'>;
  aceitarTermos: Pick<AceitarTermos<unknown>, 'rodar'>;
  textosLegais: TextosLegais;
  limiteConsulta: MiddlewareHandler;
  /** Pedidos por IP (RN-ABE-02). */
  limitePedido: MiddlewareHandler;
  limiteConfirmacao: MiddlewareHandler;
  autenticado: MiddlewareHandler;
};

export const MENSAGEM_LISTA: RespostaGenericaDto = {
  mensagem: 'Pronto! Quando houver vaga, você vai receber um convite por e-mail.',
};

export const MENSAGEM_CADASTRO: RespostaGenericaDto = {
  mensagem: 'Se este e-mail puder ser usado, você vai receber um link para confirmar o cadastro.',
};

/** Versões aceitas na tela, na forma do domínio (ausente fica de fora). */
const aceitesDe = (v: { versaoTermos?: string | undefined; versaoPrivacidade?: string | undefined }) => ({
  ...(v.versaoTermos ? { TERMOS: v.versaoTermos } : {}),
  ...(v.versaoPrivacidade ? { PRIVACIDADE: v.versaoPrivacidade } : {}),
});

/** Rotas públicas do cadastro (ADR-19): nenhuma devolve dado de conta nem revela se um e-mail existe. */
export function rotasCadastro(v1: RotasV1, d: DepsRotasCadastro): void {
  v1.get('/cadastro/estado', d.limiteConsulta, async (c) => {
    const r = await d.estado.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (e) => {
      const dto: EstadoCadastroDto = {
        modo: e.modo,
        chaveCaptcha: e.chaveCaptcha,
        versoes: e.versoes && { termos: e.versoes.TERMOS, privacidade: e.versoes.PRIVACIDADE },
      };
      return c.json(dto);
    });
  });

  v1.post(
    '/cadastro/lista-de-espera',
    d.limitePedido,
    validar('json', entrarNaListaDeEsperaSchema, ganchoValidacao),
    async (c) => {
      const { email, tokenCaptcha, ...versoes } = c.req.valid('json');
      const r = await d.entrarNaLista.rodar(
        {
          email,
          tokenCaptcha,
          aceites: aceitesDe(versoes),
        },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, () => c.json(MENSAGEM_LISTA, 202));
    },
  );

  v1.post(
    '/cadastro/solicitar',
    d.limitePedido,
    validar('json', solicitarCadastroSchema, ganchoValidacao),
    async (c) => {
      const { email, tokenCaptcha, ...versoes } = c.req.valid('json');
      const r = await d.solicitar.rodar(
        { email, tokenCaptcha, aceites: aceitesDe(versoes) },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, () => c.json(MENSAGEM_CADASTRO, 202));
    },
  );

  v1.get('/cadastro/confirmar/:token', d.limiteConsulta, async (c) => {
    const r = await d.consultarPendente.rodar({ token: c.req.param('token') }, contextoDaRequisicao(c));
    return responderResultado(c, r, (p) => {
      const dto: CadastroPendenteDto = p;
      return c.json(dto);
    });
  });

  v1.post(
    '/cadastro/confirmar',
    d.limiteConfirmacao,
    validar('json', confirmarCadastroSchema, ganchoValidacao),
    async (c) => {
      const r = await d.confirmar.rodar(
        { ...c.req.valid('json'), userAgent: userAgentDe(c) },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (s) => responderSessao(c, s, 201));
    },
  );

  const texto = (c: ContextoHttp, t: TextoLegal | undefined): Response => {
    if (!t) return responderProblema(c, naoEncontrado());
    const dto: TextoLegalDto = { versao: t.versao, texto: t.texto };
    return c.json(dto);
  };
  v1.get('/termos', d.limiteConsulta, (c) => texto(c, d.textosLegais?.TERMOS));
  v1.get('/privacidade', d.limiteConsulta, (c) => texto(c, d.textosLegais?.PRIVACIDADE));

  v1.post(
    '/eu/termos/aceitar',
    d.autenticado,
    validar('json', aceitarTermosSchema, ganchoValidacao),
    async (c) => {
      const r = await d.aceitarTermos.rodar(aceitesDe(c.req.valid('json')), contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );
}
