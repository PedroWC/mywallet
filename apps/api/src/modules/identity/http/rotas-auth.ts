import {
  excluirContaSchema,
  familiaSessaoSchema,
  loginEntradaSchema,
  type RespostaGenericaDto,
  redefinirSenhaSchema,
  type SessaoAtivaDto,
  solicitarRedefinicaoSchema,
  tokenSchema,
  trocarSenhaSchema,
  type UsuarioSessaoDto,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { MailSender } from '../../../application/mail';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado } from '../../../shared-kernel';
import type { ConsultarEu } from '../application/consultar-eu';
import type { ConsultarRedefinicao } from '../application/consultar-redefinicao';
import type { EncerrarOutrasSessoes } from '../application/encerrar-outras-sessoes';
import type { EncerrarSessao } from '../application/encerrar-sessao';
import type { Entrar } from '../application/entrar';
import type { ExcluirMinhaConta } from '../application/excluir-minha-conta';
import type { ExportarMeusDados } from '../application/exportar-meus-dados';
import type { ListarSessoes } from '../application/listar-sessoes';
import type { RedefinirSenha } from '../application/redefinir-senha';
import type { RenovarSessao } from '../application/renovar-sessao';
import type { Sair } from '../application/sair';
import type { SessaoEmitida } from '../application/sessao';
import type { SolicitarRedefinicao } from '../application/solicitar-redefinicao';
import type { TrocarSenha } from '../application/trocar-senha';
import { linkInvalido, sessaoInvalida } from '../domain/erros';
import {
  type ContextoHttp,
  contextoDaRequisicao,
  responderDesfecho,
  responderResultado,
  userAgentDe,
} from './contexto-http';
import { gravarCookieRefresh, lerCookieRefresh, limparCookieRefresh } from './cookie-refresh';
import { paraSessaoDto } from './mapeadores';

type Caso<T extends { rodar: unknown }> = Pick<T, 'rodar'>;

export type DepsRotasAuth = {
  entrar: Caso<Entrar<unknown>>;
  renovar: Caso<RenovarSessao<unknown>>;
  sair: Caso<Sair<unknown>>;
  solicitarRedefinicao: Caso<SolicitarRedefinicao<unknown>>;
  consultarRedefinicao: Caso<ConsultarRedefinicao<unknown>>;
  redefinirSenha: Caso<RedefinirSenha<unknown>>;
  trocarSenha: Caso<TrocarSenha<unknown>>;
  consultarEu: Caso<ConsultarEu<unknown>>;
  exportarMeusDados: Caso<ExportarMeusDados<unknown>>;
  excluirMinhaConta: Caso<ExcluirMinhaConta<unknown>>;
  listarSessoes: Caso<ListarSessoes<unknown>>;
  encerrarSessao: Caso<EncerrarSessao<unknown>>;
  encerrarOutrasSessoes: Caso<EncerrarOutrasSessoes<unknown>>;
  mail: Pick<MailSender, 'disponivel'>;
  limiteLogin: MiddlewareHandler;
  /** Só `POST /auth/refresh` (logout fica fora de qualquer limite). */
  limiteRefresh: MiddlewareHandler;
  limitePublico: MiddlewareHandler;
  /** `autenticar` + limite por usuário. */
  autenticado: MiddlewareHandler;
  /** Limite próprio da exportação (por usuário), aplicado depois de `autenticado`. */
  limiteExportacao: MiddlewareHandler;
};

export const MENSAGEM_ESQUECI: RespostaGenericaDto = {
  mensagem: 'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.',
};

const tokenParam = z.object({ token: tokenSchema });

export function responderSessao(c: ContextoHttp, s: SessaoEmitida, status: 200 | 201 = 200): Response {
  gravarCookieRefresh(c, s.refreshToken);
  return c.json(paraSessaoDto(s), status);
}

function recusarSessao(c: ContextoHttp): Response {
  limparCookieRefresh(c);
  return responderProblema(c, sessaoInvalida());
}

export function rotasAuth(v1: RotasV1, d: DepsRotasAuth): void {
  v1.post('/auth/login', d.limiteLogin, validar('json', loginEntradaSchema, ganchoValidacao), async (c) => {
    const { email, senha } = c.req.valid('json');
    const r = await d.entrar.rodar({ email, senha, userAgent: userAgentDe(c) }, contextoDaRequisicao(c));
    return responderResultado(c, r, (desfecho) =>
      responderDesfecho(c, desfecho, (s) => responderSessao(c, s)),
    );
  });

  v1.post('/auth/refresh', d.limiteRefresh, async (c) => {
    const cookie = lerCookieRefresh(c);
    if (cookie === null || !tokenSchema.safeParse(cookie).success) return recusarSessao(c);
    const r = await d.renovar.rodar(
      { refreshToken: cookie, userAgent: userAgentDe(c) },
      contextoDaRequisicao(c),
    );
    if (!r.ok || r.valor.tipo === 'RECUSADO') return recusarSessao(c);
    return responderSessao(c, r.valor.valor);
  });

  // Logout idempotente e sem limite de taxa: o cliente sempre sai, mesmo que a revogação falhe.
  v1.post('/auth/logout', async (c) => {
    try {
      const r = await d.sair.rodar({ refreshToken: lerCookieRefresh(c) }, contextoDaRequisicao(c));
      if (!r.ok) c.get('logger')?.warn({ code: r.erro.code }, 'logout: revogacao falhou');
    } catch (erro) {
      c.get('logger')?.warn({ err: erro }, 'logout: revogacao falhou');
    }
    limparCookieRefresh(c);
    return c.body(null, 204);
  });

  v1.post(
    '/auth/senha/esqueci',
    d.limitePublico,
    validar('json', solicitarRedefinicaoSchema, ganchoValidacao),
    async (c) => {
      if (!d.mail.disponivel) {
        c.get('logger').warn('redefinicao de senha solicitada sem SMTP configurado');
        return c.json(MENSAGEM_ESQUECI, 202);
      }
      const r = await d.solicitarRedefinicao.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.json(MENSAGEM_ESQUECI, 202));
    },
  );

  v1.get(
    '/auth/senha/redefinir/:token',
    d.limitePublico,
    validar('param', tokenParam, (resultado, c) =>
      resultado.success ? undefined : responderProblema(c, linkInvalido()),
    ),
    async (c) => {
      const r = await d.consultarRedefinicao.rodar(c.req.valid('param'), contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );

  v1.post(
    '/auth/senha/redefinir',
    d.limitePublico,
    validar('json', redefinirSenhaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.redefinirSenha.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.body(null, 204));
    },
  );

  v1.put('/auth/senha', d.autenticado, validar('json', trocarSenhaSchema, ganchoValidacao), async (c) => {
    const { senhaAtual, novaSenha } = c.req.valid('json');
    const r = await d.trocarSenha.rodar(
      { senhaAtual, novaSenha, refreshToken: lerCookieRefresh(c) },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (desfecho) => responderDesfecho(c, desfecho, () => c.body(null, 204)));
  });

  v1.get('/eu', d.autenticado, async (c) => {
    const r = await d.consultarEu.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (u) => {
      const dto: UsuarioSessaoDto = {
        id: String(u.id),
        nome: u.nome,
        email: u.email,
        papel: u.papel,
        aceiteNecessario: u.aceiteNecessario,
      };
      return c.json(dto);
    });
  });

  // HU-27 #1: só os dados do usuário do token; nenhum id na URL.
  v1.get('/eu/exportacao', d.autenticado, d.limiteExportacao, async (c) => {
    const r = await d.exportarMeusDados.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, ({ dados, nomeArquivo }) => {
      c.header('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
      c.header('Cache-Control', 'no-store');
      return c.json(dados);
    });
  });

  // HU-27 #2: só a conta do token, confirmada pela senha. Sob /auth para o cookie de refresh
  // (Path=/api/v1/auth) chegar e ser limpo na resposta.
  v1.post(
    '/auth/conta/excluir',
    d.autenticado,
    validar('json', excluirContaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.excluirMinhaConta.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (desfecho) =>
        responderDesfecho(c, desfecho, () => {
          limparCookieRefresh(c);
          return c.body(null, 204);
        }),
      );
    },
  );

  // RF-AUT-08: sob /auth para o cookie de refresh (Path=/api/v1/auth) chegar e identificar a sessão atual.
  v1.get('/auth/sessoes', d.autenticado, async (c) => {
    const r = await d.listarSessoes.rodar({ refreshToken: lerCookieRefresh(c) }, contextoDaRequisicao(c));
    return responderResultado(c, r, (sessoes) => {
      const itens: SessaoAtivaDto[] = sessoes.map((s) => ({
        id: s.familiaId,
        criadaEm: s.criadaEm.toISOString(),
        ultimoUsoEm: s.ultimoUsoEm.toISOString(),
        userAgent: s.userAgent,
        atual: s.atual,
      }));
      return c.json({ itens });
    });
  });

  v1.post('/auth/sessoes/encerrar-outras', d.autenticado, async (c) => {
    const r = await d.encerrarOutrasSessoes.rodar(
      { refreshToken: lerCookieRefresh(c) },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (v) => c.json({ encerradas: v.encerradas }));
  });

  v1.delete('/auth/sessoes/:id', d.autenticado, async (c) => {
    // Id malformado = mesmo 404 do inexistente (RN-ISO-03).
    const id = familiaSessaoSchema.safeParse(c.req.param('id'));
    if (!id.success) return responderProblema(c, naoEncontrado());
    const r = await d.encerrarSessao.rodar(
      { familiaId: id.data, refreshToken: lerCookieRefresh(c) },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (v) => {
      if (v.atual) limparCookieRefresh(c);
      return c.body(null, 204);
    });
  });
}
