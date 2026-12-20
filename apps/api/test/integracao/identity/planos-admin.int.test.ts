import { describe, expect, test } from 'bun:test';
import type { AssinaturaAdminDto, ListaDto, MeuPlanoDto, PlanoDto, UsuarioAdminDto } from '@extrato/shared';
import { MailFalso } from '../../support/identity';
import { atribuirPlano } from '../../support/planos';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

const json = async <T>(res: Response) => (await res.json()) as T;

async function montar(mail: MailFalso = new MailFalso()) {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const app = await criarAppDeTeste({ relogio, mail });
  const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
  const alvo = await criarUsuarioDeTeste(pool, {});
  const tokenAdmin = await emitirAccessToken(admin, relogio);
  const tokenAlvo = await emitirAccessToken(alvo, relogio);
  const pedir = (token: string, metodo: string, caminho: string, corpo?: unknown) =>
    app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.77',
        Authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
  const planos = async () =>
    (await json<ListaDto<PlanoDto>>(await pedir(tokenAdmin, 'GET', '/admin/planos'))).itens;
  return { pool, relogio, mail, admin, alvo, tokenAdmin, tokenAlvo, pedir, planos };
}

describe('T2-O4 planos: administração (ADR-18, D-11)', () => {
  test('T2-O4 CA-P08: o catálogo traz FUNDADOR (padrão), GRATUITO e PESSOAL; admin edita limites com motivo e a ação é auditada', async () => {
    const m = await montar();
    const lista = await m.planos();
    expect(lista.map((p) => p.codigo)).toEqual(expect.arrayContaining(['FUNDADOR', 'GRATUITO', 'PESSOAL']));
    expect(lista.find((p) => p.codigo === 'FUNDADOR')?.padrao).toBe(true);
    const gratuito = lista.find((p) => p.codigo === 'GRATUITO') as PlanoDto;
    const res = await m.pedir(m.tokenAdmin, 'PUT', `/admin/planos/${gratuito.id}`, {
      nome: gratuito.nome,
      ativo: true,
      padrao: false,
      limites: { ...gratuito.limites, etiquetas: 17 },
      motivo: 'ajuste de teste',
    });
    expect(res.status).toBe(200);
    expect((await json<PlanoDto>(res)).limites.etiquetas).toBe(17);
    const aud = await consultar<{ N: number }>(
      m.pool,
      "SELECT count(*)::int AS n FROM auditoria WHERE acao = 'PLANO_ALTERADO' AND ator_id = :u",
      { u: m.admin.id },
    );
    expect(aud[0]?.N).toBe(1);
    // restaura
    await m.pedir(m.tokenAdmin, 'PUT', `/admin/planos/${gratuito.id}`, {
      nome: gratuito.nome,
      ativo: true,
      padrao: false,
      limites: gratuito.limites,
      motivo: 'restaura',
    });
  });

  test('T2-O4 CA-P08: plano padrão tem de continuar ativo e único → 422 PLANO_PADRAO_INVALIDO; motivo vazio → 422 MOTIVO_OBRIGATORIO', async () => {
    const m = await montar();
    const fundador = (await m.planos()).find((p) => p.padrao) as PlanoDto;
    const desativar = await m.pedir(m.tokenAdmin, 'PUT', `/admin/planos/${fundador.id}`, {
      nome: fundador.nome,
      ativo: false,
      padrao: true,
      limites: fundador.limites,
      motivo: 'teste',
    });
    expect(desativar.status).toBe(422);
    expect((await json<{ code: string }>(desativar)).code).toBe('PLANO_PADRAO_INVALIDO');
    const semMotivo = await m.pedir(m.tokenAdmin, 'PUT', `/admin/planos/${fundador.id}`, {
      nome: fundador.nome,
      ativo: true,
      padrao: true,
      limites: fundador.limites,
      motivo: '',
    });
    expect(semMotivo.status).toBe(422);
    expect((await json<{ code: string }>(semMotivo)).code).toBe('MOTIVO_OBRIGATORIO');
  });

  test('T2-O4 CA-P09: admin muda plano, status e limites extra do usuário (204); o usuário vê no GET /eu/plano; ação auditada', async () => {
    const m = await montar();
    const pessoal = (await m.planos()).find((p) => p.codigo === 'PESSOAL') as PlanoDto;
    const res = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: Number(pessoal.id),
      status: 'TESTE',
      limitesExtra: { etiquetas: 5 },
      motivo: 'piloto',
    });
    expect(res.status).toBe(204);
    const meu = await json<MeuPlanoDto>(await m.pedir(m.tokenAlvo, 'GET', '/eu/plano'));
    expect(meu.plano.codigo).toBe('PESSOAL');
    expect(meu.status).toBe('TESTE');
    expect(meu.limites.etiquetas).toBe(5);
    const aud = await consultar<{ N: number }>(
      m.pool,
      "SELECT count(*)::int AS n FROM auditoria WHERE acao = 'ASSINATURA_ALTERADA' AND alvo_id = :u",
      { u: m.alvo.id },
    );
    expect(aud[0]?.N).toBe(1);
  });

  test('T2-O4 CA-P09: plano inexistente → 404/422 estável e motivo obrigatório', async () => {
    const m = await montar();
    const inexistente = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: 999999,
      status: 'ATIVA',
      limitesExtra: {},
      motivo: 'teste',
    });
    expect([404, 422]).toContain(inexistente.status);
    expect((await json<{ code: string }>(inexistente)).code).toBe('PLANO_INEXISTENTE');
    const semMotivo = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: 1,
      status: 'ATIVA',
      limitesExtra: {},
      motivo: '',
    });
    expect(semMotivo.status).toBe(422);
    expect((await json<{ code: string }>(semMotivo)).code).toBe('MOTIVO_OBRIGATORIO');
  });

  test('T2-O4 CA-P11: cortesia exige fim futuro; ao vencer, o usuário volta ao plano de antes sem ninguém mexer', async () => {
    const m = await montar();
    const planos = await m.planos();
    const gratuito = planos.find((p) => p.codigo === 'GRATUITO') as PlanoDto;
    const pessoal = planos.find((p) => p.codigo === 'PESSOAL') as PlanoDto;
    await atribuirPlano(m.pool, m.alvo.id, {});
    await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: Number(gratuito.id),
      status: 'ATIVA',
      limitesExtra: {},
      motivo: 'base',
    });
    const passado = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: Number(pessoal.id),
      status: 'ATIVA',
      limitesExtra: {},
      cortesia: { ate: '2026-12-01T00:00:00Z' },
      motivo: 'cortesia vencida',
    });
    expect(passado.status).toBe(422);
    expect((await json<{ code: string }>(passado)).code).toBe('CORTESIA_SEM_FIM');
    const ok = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: Number(pessoal.id),
      status: 'ATIVA',
      limitesExtra: {},
      cortesia: { ate: '2026-12-20T00:00:00Z' },
      motivo: 'cortesia',
    });
    expect(ok.status).toBe(204);
    expect((await json<MeuPlanoDto>(await m.pedir(m.tokenAlvo, 'GET', '/eu/plano'))).plano.codigo).toBe(
      'PESSOAL',
    );
    m.relogio.definir('2026-12-21T12:00:00Z');
    const tokenDepois = await emitirAccessToken(m.alvo, m.relogio);
    const depois = await json<MeuPlanoDto>(await m.pedir(tokenDepois, 'GET', '/eu/plano'));
    expect(depois.plano.codigo).toBe('GRATUITO');
  });

  test('T2-O4 CA-P10: a lista de usuários do admin traz plano, status e contagens, nunca valores financeiros', async () => {
    const m = await montar();
    const res = await m.pedir(m.tokenAdmin, 'GET', '/admin/usuarios');
    expect(res.status).toBe(200);
    const itens = (await json<ListaDto<UsuarioAdminDto>>(res)).itens;
    const a = itens.find(
      (u) => u.id === String(m.alvo.id) || u.id === (m.alvo.id as unknown),
    ) as UsuarioAdminDto;
    expect(a.assinatura).toBeDefined();
    const ass = a.assinatura as AssinaturaAdminDto;
    expect(Object.keys(ass.uso).sort()).toEqual(expect.arrayContaining(['lancamentosPorMes', 'etiquetas']));
    const texto = JSON.stringify(itens);
    expect(texto).not.toMatch(/valor|descricao|estabelecimento/i);
  });

  test('T2-O4 CA-P10: GET /eu/plano de A nunca mostra dados de B', async () => {
    const m = await montar();
    const outro = await criarUsuarioDeTeste(m.pool, {});
    await atribuirPlano(m.pool, outro.id, { etiquetas: 1 });
    const meu = await json<MeuPlanoDto>(await m.pedir(m.tokenAlvo, 'GET', '/eu/plano'));
    expect(meu.limites.etiquetas).not.toBe(1);
  });

  test('T2-O4 CA-P18: cortesia além de 1 ano → 422 CORTESIA_SEM_FIM; o admin não rebaixa a própria conta → 422 ASSINATURA_PROPRIA_BLOQUEADA', async () => {
    const m = await montar();
    const pessoal = (await m.planos()).find((p) => p.codigo === 'PESSOAL') as PlanoDto;
    const longa = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: Number(pessoal.id),
      status: 'ATIVA',
      limitesExtra: {},
      cortesia: { ate: '2030-01-01T00:00:00Z' },
      motivo: 'longa demais',
    });
    expect(longa.status).toBe(422);
    expect((await json<{ code: string }>(longa)).code).toBe('CORTESIA_SEM_FIM');
    const proprio = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.admin.id}/assinatura`, {
      planoId: Number(pessoal.id),
      status: 'SOMENTE_LEITURA',
      limitesExtra: {},
      motivo: 'teste',
    });
    expect(proprio.status).toBe(422);
    expect((await json<{ code: string }>(proprio)).code).toBe('ASSINATURA_PROPRIA_BLOQUEADA');
  });

  test('T2-O4 CA-M08: ao mudar o plano, o usuário recebe um aviso por e-mail sem dados financeiros', async () => {
    const mail = new MailFalso();
    const m = await montar(mail);
    const pessoal = (await m.planos()).find((p) => p.codigo === 'PESSOAL') as PlanoDto;
    const res = await m.pedir(m.tokenAdmin, 'PUT', `/admin/usuarios/${m.alvo.id}/assinatura`, {
      planoId: Number(pessoal.id),
      status: 'ATIVA',
      limitesExtra: {},
      motivo: 'upgrade',
    });
    expect(res.status).toBe(204);
    await new Promise((r) => setTimeout(r, 50));
    const aviso = mail.enviados.find((e) => e.para === m.alvo.email);
    expect(aviso?.assunto).toBe('Seu plano no Extrato mudou');
    expect(aviso?.texto).toContain('Pessoal');
    expect(aviso?.texto).not.toMatch(/R\$|valor/i);
  });

  test('T2-O4 CA-P20: o usuário pede ampliação (204), o pedido entra na auditoria no nome dele; sem token → 401; recurso inválido → 400', async () => {
    const m = await montar();
    const ok = await m.pedir(m.tokenAlvo, 'POST', '/eu/plano/ampliacao', {
      recurso: 'etiquetas',
      mensagem: 'preciso de mais',
    });
    expect(ok.status).toBe(204);
    const aud = await consultar<{ N: number }>(
      m.pool,
      "SELECT count(*)::int AS n FROM auditoria WHERE acao = 'AMPLIACAO_SOLICITADA' AND ator_id = :u AND alvo_id = :u",
      { u: m.alvo.id },
    );
    expect(aud[0]?.N).toBe(1);
    const ruim = await m.pedir(m.tokenAlvo, 'POST', '/eu/plano/ampliacao', { recurso: 'outra-coisa' });
    expect(ruim.status).toBe(400);
    const semToken = await (await criarAppDeTeste()).request('/api/v1/eu/plano/ampliacao', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Real-IP': '198.51.100.55' },
      body: '{}',
    });
    expect(semToken.status).toBe(401);
  });

  test('T2-O4 CA-M09: conta criada por convite ou pelo operador nasce com e-mail verificado; a lista do admin mostra o estado', async () => {
    const m = await montar();
    const res = await m.pedir(m.tokenAdmin, 'GET', '/admin/usuarios');
    const itens = (await json<ListaDto<UsuarioAdminDto>>(res)).itens;
    const a = itens.find((u) => u.email === m.alvo.email) as UsuarioAdminDto;
    expect(a.emailVerificado).toBe(true);
    await m.pool.query('UPDATE usuario SET email_verificado_em = NULL WHERE id = $1', [m.alvo.id]);
    const depois = (
      await json<ListaDto<UsuarioAdminDto>>(await m.pedir(m.tokenAdmin, 'GET', '/admin/usuarios'))
    ).itens;
    expect(depois.find((u) => u.email === m.alvo.email)?.emailVerificado).toBe(false);
  });

  test('T2-O4 CA-P14: excluir a conta remove a assinatura do usuário (resíduo zero) e mantém a dos outros', async () => {
    const m = await montar();
    const outro = await criarUsuarioDeTeste(m.pool, {});
    await atribuirPlano(m.pool, m.alvo.id, { etiquetas: 3 });
    await atribuirPlano(m.pool, outro.id, { etiquetas: 4 });
    const res = await m.pedir(m.tokenAdmin, 'POST', `/admin/usuarios/${m.alvo.id}/excluir`, {
      email: m.alvo.email,
    });
    expect(res.status).toBe(204);
    const conta = async (id: number) =>
      (
        await consultar<{ N: number }>(
          m.pool,
          'SELECT count(*)::int AS n FROM assinatura WHERE usuario_id = :id',
          { id },
        )
      )[0]?.N;
    expect(await conta(m.alvo.id)).toBe(0);
    expect(await conta(outro.id)).toBe(1);
  });
});
