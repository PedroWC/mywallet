import {
  ajustarLimitesTokenSchema,
  alterarAssinaturaSchema,
  alterarPapelSchema,
  atualizarPlanoSchema,
  type ConfiguracaoCadastroDto,
  type ConviteDto,
  configurarCadastroSchema,
  criarConviteSchema,
  type EntradaListaDeEsperaDto,
  type EventoAuditoriaDto,
  excluirUsuarioSchema,
  idDeTextoSchema,
  type LiberacaoListaDeEsperaDto,
  type LinkRedefinicaoDto,
  type ListaDto,
  liberarListaDeEsperaSchema,
  type MetricasDto,
  metricasQuerySchema,
  type PaginaDto,
  type PainelAdminDto,
  type PlanoDto,
  paginacaoSchema,
  painelAdminQuerySchema,
  reemitirConviteSchema,
  type UsuarioAdminDto,
} from '@extrato/shared';
import type { Hook } from '@hono/zod-validator';
import type { Env, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { ErroDeNegocio } from '../../../shared-kernel';
import type { AjustarLimitesToken } from '../application/ajustar-limites-token';
import type { AlterarAssinatura } from '../application/alterar-assinatura';
import type { AlterarPapel } from '../application/alterar-papel';
import type { AtualizarPlano } from '../application/atualizar-plano';
import type { BloquearUsuario } from '../application/bloquear-usuario';
import type { ConfigurarCadastro, ConsultarConfiguracaoCadastro } from '../application/configurar-cadastro';
import type { ConsultarMetricas } from '../application/consultar-metricas';
import type { ConsultarPainelAdmin } from '../application/consultar-painel-admin';
import type { CriarConvite } from '../application/criar-convite';
import type { DesbloquearUsuario } from '../application/desbloquear-usuario';
import type { ExcluirUsuario } from '../application/excluir-usuario';
import type { GerarLinkRedefinicao } from '../application/gerar-link-redefinicao';
import type { LiberarListaDeEspera, ListarListaDeEspera } from '../application/lista-de-espera';
import type { ListarAuditoria } from '../application/listar-auditoria';
import type { ListarConvites } from '../application/listar-convites';
import type { ListarPlanos } from '../application/listar-planos';
import type { ListarUsuarios } from '../application/listar-usuarios';
import type { ReemitirConvite } from '../application/reemitir-convite';
import type { RevogarConvite } from '../application/revogar-convite';
import { contextoDaRequisicao, responderResultado } from './contexto-http';
import { limparCookieRefresh } from './cookie-refresh';
import {
  paraConfiguracaoCadastroDto,
  paraConviteCriadoDto,
  paraConviteDto,
  paraEventoAuditoriaDto,
  paraPlanoDto,
  paraUsuarioAdminDto,
} from './mapeadores';

type Caso<T extends { rodar: unknown }> = Pick<T, 'rodar'>;

export type DepsRotasAdmin = {
  listarUsuarios: Caso<ListarUsuarios<unknown>>;
  bloquear: Caso<BloquearUsuario<unknown>>;
  desbloquear: Caso<DesbloquearUsuario<unknown>>;
  alterarPapel: Caso<AlterarPapel<unknown>>;
  ajustarLimitesToken: Caso<AjustarLimitesToken<unknown>>;
  excluirUsuario: Caso<ExcluirUsuario<unknown>>;
  gerarLinkRedefinicao: Caso<GerarLinkRedefinicao<unknown>>;
  listarConvites: Caso<ListarConvites<unknown>>;
  criarConvite: Caso<CriarConvite<unknown>>;
  revogarConvite: Caso<RevogarConvite<unknown>>;
  reemitirConvite: Caso<ReemitirConvite<unknown>>;
  listarAuditoria: Caso<ListarAuditoria<unknown>>;
  consultarPainel: Caso<ConsultarPainelAdmin<unknown>>;
  consultarMetricas: Caso<ConsultarMetricas<unknown>>;
  listarPlanos: Caso<ListarPlanos<unknown>>;
  atualizarPlano: Caso<AtualizarPlano<unknown>>;
  alterarAssinatura: Caso<AlterarAssinatura<unknown>>;
  consultarCadastro: Caso<ConsultarConfiguracaoCadastro<unknown>>;
  configurarCadastro: Caso<ConfigurarCadastro<unknown>>;
  listarEspera: Caso<ListarListaDeEspera<unknown>>;
  liberarEspera: Caso<LiberarListaDeEspera<unknown>>;
  /** `autenticar` + limite por usuário + `exigirPermissaoDaRota`. */
  admin: MiddlewareHandler;
};

const idParam = validar('param', z.object({ id: idDeTextoSchema }), ganchoValidacao);

const periodoInvalido: Hook<unknown, Env, string> = (r, c) =>
  r.success
    ? undefined
    : responderProblema(
        c,
        new ErroDeNegocio('REGRA', 'ENTRADA_INVALIDA', 'Peça de 1 a 24 meses.', {
          erros: [{ campo: 'meses', mensagem: 'Peça de 1 a 24 meses.' }],
        }),
      );

export function rotasAdmin(v1: RotasV1, d: DepsRotasAdmin): void {
  v1.use('/admin/*', d.admin);

  v1.get('/admin/usuarios', async (c) => {
    const r = await d.listarUsuarios.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (us) => {
      const dto: ListaDto<UsuarioAdminDto> = { itens: us.map(paraUsuarioAdminDto) };
      return c.json(dto);
    });
  });

  v1.post('/admin/usuarios/:id/bloquear', idParam, async (c) => {
    const r = await d.bloquear.rodar({ usuarioId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraUsuarioAdminDto(s.usuario)));
  });

  v1.post('/admin/usuarios/:id/desbloquear', idParam, async (c) => {
    const r = await d.desbloquear.rodar({ usuarioId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraUsuarioAdminDto(s.usuario)));
  });

  v1.put(
    '/admin/usuarios/:id/papel',
    idParam,
    validar('json', alterarPapelSchema, ganchoValidacao),
    async (c) => {
      const r = await d.alterarPapel.rodar(
        { usuarioId: c.req.valid('param').id, papel: c.req.valid('json').papel },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (s) => c.json(paraUsuarioAdminDto(s.usuario)));
    },
  );

  v1.put(
    '/admin/usuarios/:id/limites-token',
    idParam,
    validar('json', ajustarLimitesTokenSchema, ganchoValidacao),
    async (c) => {
      const r = await d.ajustarLimitesToken.rodar(
        { usuarioId: c.req.valid('param').id, ...c.req.valid('json') },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (s) => c.json(s));
    },
  );

  // ADR-18: catálogo e assinatura. Só plano, status e limites; nunca dado financeiro (D-11).
  v1.get('/admin/planos', async (c) => {
    const r = await d.listarPlanos.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (ps) => {
      const dto: ListaDto<PlanoDto> = { itens: ps.map(paraPlanoDto) };
      return c.json(dto);
    });
  });

  v1.put('/admin/planos/:id', idParam, validar('json', atualizarPlanoSchema, ganchoValidacao), async (c) => {
    const { precoMensalCentavos, ...dados } = c.req.valid('json');
    const r = await d.atualizarPlano.rodar(
      { id: c.req.valid('param').id, ...dados, precoMensal: precoMensalCentavos },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (p) => c.json(paraPlanoDto(p)));
  });

  v1.put(
    '/admin/usuarios/:id/assinatura',
    idParam,
    validar('json', alterarAssinaturaSchema, ganchoValidacao),
    async (c) => {
      const { cortesia, ...resto } = c.req.valid('json');
      const r = await d.alterarAssinatura.rodar(
        {
          usuarioId: c.req.valid('param').id,
          ...resto,
          cortesia: cortesia ? { ...(cortesia.ate ? { ate: new Date(cortesia.ate) } : {}) } : null,
        },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );

  v1.post(
    '/admin/usuarios/:id/excluir',
    idParam,
    validar('json', excluirUsuarioSchema, ganchoValidacao),
    async (c) => {
      const ctx = contextoDaRequisicao(c);
      const alvoId = c.req.valid('param').id;
      const r = await d.excluirUsuario.rodar({ usuarioId: alvoId, email: c.req.valid('json').email }, ctx);
      return responderResultado(c, r, () => {
        // Admin que excluiu a si mesmo: o cookie de refresh dele não vale mais.
        if (alvoId === ctx.usuarioId) limparCookieRefresh(c);
        return c.body(null, 204);
      });
    },
  );

  v1.post('/admin/usuarios/:id/link-redefinicao', idParam, async (c) => {
    const r = await d.gerarLinkRedefinicao.rodar(
      { usuarioId: c.req.valid('param').id },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (s) => {
      const dto: LinkRedefinicaoDto = {
        ...(s.link === null ? {} : { link: s.link }),
        expiraEm: s.expiraEm.toISOString(),
        emailEnviado: s.emailEnviado,
      };
      return c.json(dto, 201);
    });
  });

  v1.get('/admin/convites', async (c) => {
    const r = await d.listarConvites.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (cs) => {
      const dto: ListaDto<ConviteDto> = { itens: cs.map(paraConviteDto) };
      return c.json(dto);
    });
  });

  v1.post('/admin/convites', validar('json', criarConviteSchema, ganchoValidacao), async (c) => {
    const r = await d.criarConvite.rodar(c.req.valid('json'), contextoDaRequisicao(c));
    return responderResultado(c, r, (e) => c.json(paraConviteCriadoDto(e), 201));
  });

  v1.post('/admin/convites/:id/revogar', idParam, async (c) => {
    const r = await d.revogarConvite.rodar({ conviteId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (cv) => c.json(paraConviteDto(cv)));
  });

  v1.post(
    '/admin/convites/:id/reemitir',
    idParam,
    validar('json', reemitirConviteSchema, ganchoValidacao),
    async (c) => {
      const r = await d.reemitirConvite.rodar(
        { conviteId: c.req.valid('param').id, validadeDias: c.req.valid('json').validadeDias },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (e) => c.json(paraConviteCriadoDto(e), 201));
    },
  );

  // T2-O6 (A2, A3): modo do cadastro público e lista de espera.
  v1.get('/admin/cadastro', async (c) => {
    const r = await d.consultarCadastro.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => {
      const dto: ConfiguracaoCadastroDto = paraConfiguracaoCadastroDto(s);
      return c.json(dto);
    });
  });

  v1.put('/admin/cadastro', validar('json', configurarCadastroSchema, ganchoValidacao), async (c) => {
    const r = await d.configurarCadastro.rodar(c.req.valid('json'), contextoDaRequisicao(c));
    return responderResultado(c, r, (s) => c.json(paraConfiguracaoCadastroDto(s)));
  });

  v1.get('/admin/lista-de-espera', async (c) => {
    const r = await d.listarEspera.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (es) => {
      const dto: ListaDto<EntradaListaDeEsperaDto> = {
        itens: es.map((e) => ({ id: String(e.id), email: e.email, criadoEm: e.criadoEm.toISOString() })),
      };
      return c.json(dto);
    });
  });

  v1.post(
    '/admin/lista-de-espera/liberar',
    validar('json', liberarListaDeEsperaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.liberarEspera.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (l) => {
        const dto: LiberacaoListaDeEsperaDto = {
          convites: l.convites.map((v) => ({ ...v, expiraEm: v.expiraEm.toISOString() })),
          semConvite: l.semConvite,
        };
        return c.json(dto, 201);
      });
    },
  );

  // 9c: estado operacional só com agregados (D-04).
  v1.get('/admin/painel', validar('query', painelAdminQuerySchema, ganchoValidacao), async (c) => {
    const r = await d.consultarPainel.rodar(
      { dia: c.req.valid('query').dia ?? null },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (p) => {
      const dto: PainelAdminDto = {
        geradoEm: p.geradoEm.toISOString(),
        usuarios: p.usuarios,
        convites: p.convites,
        importacoes: p.importacoes,
        erros: p.erros,
        grupos: p.grupos.map((g) => ({ ...g, ultimoEm: g.ultimoEm.toISOString() })),
        atencao: p.atencao,
        email: p.email,
      };
      return c.json(dto);
    });
  });

  // T2-O8 (D3): números do serviço, sem dado de pessoa (RN-MET). Período fora da faixa responde 422 (CA-M07).
  v1.get('/admin/metricas', validar('query', metricasQuerySchema, periodoInvalido), async (c) => {
    const r = await d.consultarMetricas.rodar(c.req.valid('query'), contextoDaRequisicao(c));
    return responderResultado(c, r, (m) => {
      const dto: MetricasDto = { ...m, geradoEm: m.geradoEm.toISOString() };
      return c.json(dto);
    });
  });

  v1.get('/admin/auditoria', validar('query', paginacaoSchema, ganchoValidacao), async (c) => {
    const r = await d.listarAuditoria.rodar(c.req.valid('query'), contextoDaRequisicao(c));
    return responderResultado(c, r, (p) => {
      const dto: PaginaDto<EventoAuditoriaDto> = {
        itens: p.itens.map(paraEventoAuditoriaDto),
        pagina: p.pagina,
        tamanho: p.tamanho,
        total: p.total,
      };
      return c.json(dto);
    });
  });
}
