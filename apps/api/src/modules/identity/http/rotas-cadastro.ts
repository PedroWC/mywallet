import {
  aceitarTermosSchema,
  type EstadoCadastroDto,
  entrarNaListaDeEsperaSchema,
  type RespostaGenericaDto,
  type TextoLegalDto,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado } from '../../../shared-kernel';
import type { AceitarTermos } from '../application/aceitar-termos';
import type { ConsultarEstadoCadastro } from '../application/estado-do-cadastro';
import type { EntrarNaListaDeEspera } from '../application/lista-de-espera';
import type { TextoLegal, TextosLegais } from '../domain/cadastro';
import { type ContextoHttp, contextoDaRequisicao, responderResultado } from './contexto-http';

export type DepsRotasCadastro = {
  estado: Pick<ConsultarEstadoCadastro<unknown>, 'rodar'>;
  entrarNaLista: Pick<EntrarNaListaDeEspera<unknown>, 'rodar'>;
  aceitarTermos: Pick<AceitarTermos<unknown>, 'rodar'>;
  textosLegais: TextosLegais;
  limiteConsulta: MiddlewareHandler;
  /** Pedidos por IP (RN-CAD-02). */
  limitePedido: MiddlewareHandler;
  autenticado: MiddlewareHandler;
};

export const MENSAGEM_LISTA: RespostaGenericaDto = {
  mensagem: 'Pronto! Quando houver vaga, você vai receber um convite por e-mail.',
};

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
      const { email, versaoPrivacidade, tokenCaptcha } = c.req.valid('json');
      const r = await d.entrarNaLista.rodar(
        {
          email,
          tokenCaptcha,
          aceites: { ...(versaoPrivacidade ? { PRIVACIDADE: versaoPrivacidade } : {}) },
        },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, () => c.json(MENSAGEM_LISTA, 202));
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
      const { versaoTermos, versaoPrivacidade } = c.req.valid('json');
      const r = await d.aceitarTermos.rodar(
        {
          ...(versaoTermos ? { TERMOS: versaoTermos } : {}),
          ...(versaoPrivacidade ? { PRIVACIDADE: versaoPrivacidade } : {}),
        },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );
}
