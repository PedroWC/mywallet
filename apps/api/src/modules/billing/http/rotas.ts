import {
  alterarCupomSchema,
  aplicarCupomSchema,
  cobrancasAdminSchema,
  configurarCobrancaSchema,
  criarCupomSchema,
  idDeTextoSchema,
  pagamentoManualSchema,
  paginaDeCobrancasSchema,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Relogio, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { PlanosPublicos, SituacaoDaCobranca } from '../application/configurar-cobranca';
import type { PaginaDeCobrancas } from '../application/listar-cobrancas';
import type { EntradaPagamentoManual } from '../application/registrar-pagamento-manual';
import type { Cobranca, ConfiguracaoDeCobranca, Cupom } from '../domain/cobranca';
import type { FiltroDeCobrancas } from '../domain/repositorios';
import {
  paraCobrancaAdminDto,
  paraCobrancaDto,
  paraConfiguracaoDto,
  paraCupomDto,
  paraPaginaDto,
  paraPlanosPublicosDto,
} from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasBilling = {
  relogio: Relogio;
  autenticado: MiddlewareHandler;
  /** Sessão com a permissão da rota e o limite por usuário, a mesma guarda das rotas de `identity`. */
  admin: MiddlewareHandler;
  limitePublico: MiddlewareHandler;
  /** Tentativas de cupom por usuário: o código é curto e adivinhável. */
  limiteCupom: MiddlewareHandler;
  planosPublicos: Caso<undefined, PlanosPublicos>;
  consultarConfiguracao: Caso<undefined, SituacaoDaCobranca>;
  configurar: Caso<
    Pick<ConfiguracaoDeCobranca, 'vendaAtiva' | 'diasTeste' | 'planoTesteId' | 'diasCarencia'>,
    SituacaoDaCobranca
  >;
  minhasCobrancas: Caso<{ antesDe?: number | undefined; limite: number }, PaginaDeCobrancas>;
  cobrancasAdmin: Caso<FiltroDeCobrancas, PaginaDeCobrancas>;
  pagamentoManual: Caso<EntradaPagamentoManual, Cobranca>;
  aplicarCupom: Caso<{ codigo: string }, void>;
  listarCupons: Caso<undefined, Cupom[]>;
  criarCupom: Caso<Pick<Cupom, 'codigo' | 'dias' | 'validoAte' | 'maxUsos'>, Cupom>;
  alterarCupom: Caso<{ id: number; ativo: boolean }, Cupom>;
};

const idParam = validar('param', z.object({ id: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

export function rotasBilling(v1: RotasV1, d: DepsRotasBilling): void {
  v1.get('/planos', d.limitePublico, async (c) => {
    const r = await d.planosPublicos.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (p) => c.json(paraPlanosPublicosDto(p)));
  });

  v1.get(
    '/eu/cobrancas',
    d.autenticado,
    validar('query', paginaDeCobrancasSchema, ganchoValidacao),
    async (c) => {
      const r = await d.minhasCobrancas.rodar(c.req.valid('query'), contextoDaRequisicao(c));
      return responderResultado(c, r, (p) =>
        c.json(paraPaginaDto(p, (x) => paraCobrancaDto(x, d.relogio.agora()))),
      );
    },
  );

  v1.post(
    '/eu/cupom',
    d.autenticado,
    d.limiteCupom,
    validar('json', aplicarCupomSchema, ganchoValidacao),
    async (c) => {
      const r = await d.aplicarCupom.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );

  v1.get('/admin/cobranca', d.admin, async (c) => {
    const r = await d.consultarConfiguracao.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraConfiguracaoDto(s)));
  });

  v1.put(
    '/admin/cobranca',
    d.admin,
    validar('json', configurarCobrancaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.configurar.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (s) => c.json(paraConfiguracaoDto(s)));
    },
  );

  v1.get('/admin/cobrancas', d.admin, validar('query', cobrancasAdminSchema, ganchoValidacao), async (c) => {
    const r = await d.cobrancasAdmin.rodar(c.req.valid('query'), contextoDaRequisicao(c));
    return responderResultado(c, r, (p) =>
      c.json(paraPaginaDto(p, (x) => paraCobrancaAdminDto(x, d.relogio.agora()))),
    );
  });

  v1.post(
    '/admin/usuarios/:id/pagamentos',
    d.admin,
    idParam,
    validar('json', pagamentoManualSchema, ganchoValidacao),
    async (c) => {
      const { valorCentavos, recebidoEm, observacao, planoId } = c.req.valid('json');
      const r = await d.pagamentoManual.rodar(
        {
          usuarioId: c.req.valid('param').id,
          planoId,
          valor: valorCentavos,
          recebidoEm: new Date(recebidoEm),
          observacao: observacao || null,
          chave: c.req.header('Idempotency-Key') ?? null,
        },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (x) => c.json(paraCobrancaDto(x, d.relogio.agora()), 201));
    },
  );

  v1.get('/admin/cupons', d.admin, async (c) => {
    const r = await d.listarCupons.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (cs) => c.json({ itens: cs.map(paraCupomDto) }));
  });

  v1.post('/admin/cupons', d.admin, validar('json', criarCupomSchema, ganchoValidacao), async (c) => {
    const { validoAte, ...dados } = c.req.valid('json');
    const r = await d.criarCupom.rodar(
      { ...dados, validoAte: validoAte === null ? null : new Date(validoAte) },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (x) => c.json(paraCupomDto(x), 201));
  });

  v1.patch(
    '/admin/cupons/:id',
    d.admin,
    idParam,
    validar('json', alterarCupomSchema, ganchoValidacao),
    async (c) => {
      const r = await d.alterarCupom.rodar(
        { id: c.req.valid('param').id, ativo: c.req.valid('json').ativo },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (x) => c.json(paraCupomDto(x)));
    },
  );
}
