import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { inserirLancamentoDireto } from '../../support/lancamentos';
import { obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste();
  const u = await criarUsuarioDeTeste(pool, { nome: 'Ana Teste' });
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
    const { ok } = await import('../../../src/shared-kernel');
    await new OnboardingPostgres().garantir(cx, u.id, u.nome);
    return ok(undefined);
  });
  if (!r.ok) throw r.erro;
  const token = await emitirAccessToken(u);
  const pedir = (metodo: string, caminho: string, corpo?: unknown, comToken = true) =>
    app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.77',
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...(comToken ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
  return { pool, u, pedir };
}

type Item = { id: number; nome: string; ativo: boolean; titular?: boolean };
const lista = async (res: Response) => ((await res.json()) as { itens: Item[] }).itens;

describe('HTTP de cadastros (Fase 2)', () => {
  test('HU-06 #1/#2: crédito exige dias; emissor omitido vira GENERICO; emissor inválido é 400', async () => {
    const { pedir } = await montar();
    const sem = await pedir('POST', '/meios-pagamento', { nome: 'C6 crédito', tipo: 'CREDITO' });
    expect(sem.status).toBe(400);
    const campos = ((await sem.json()).erros as { campo: string }[]).map((e) => e.campo);
    expect(campos).toContain('diaFechamento');
    expect(campos).toContain('diaVencimento');

    const c6 = await pedir('POST', '/meios-pagamento', {
      nome: 'C6 crédito',
      tipo: 'CREDITO',
      diaFechamento: 10,
      diaVencimento: 17,
      emissor: 'C6',
    });
    expect(c6.status).toBe(201);
    expect(await c6.json()).toMatchObject({
      diaFechamento: 10,
      diaVencimento: 17,
      emissor: 'C6',
      ativo: true,
    });

    const generico = await pedir('POST', '/meios-pagamento', {
      nome: 'Outro crédito',
      tipo: 'CREDITO',
      diaFechamento: 5,
      diaVencimento: 12,
    });
    expect((await generico.json()).emissor).toBe('GENERICO');

    const ruim = await pedir('POST', '/meios-pagamento', {
      nome: 'Nu',
      tipo: 'CREDITO',
      diaFechamento: 5,
      diaVencimento: 12,
      emissor: 'NUBANK',
    });
    expect(ruim.status).toBe(400);
  });

  test('HU-06 #3/#4 e RN-CAD-05: em uso não exclui, inativa; inativo some da lista', async () => {
    const { pool, u, pedir } = await montar();
    const meio = (await lista(await pedir('GET', '/meios-pagamento')))[0] as Item;
    const titular = (await lista(await pedir('GET', '/responsaveis')))[0] as Item;
    await inserirLancamentoDireto(pool, u.id, { meioId: meio.id, responsavelId: titular.id });

    const del = await pedir('DELETE', `/meios-pagamento/${meio.id}`);
    expect(del.status).toBe(409);
    const corpo = await del.json();
    expect(corpo.code).toBe('CADASTRO_EM_USO');
    expect(corpo.detail).toBe('Este item tem lançamentos vinculados. Inative em vez de excluir.');

    const ina = await pedir('POST', `/meios-pagamento/${meio.id}/inativar`);
    expect(ina.status).toBe(200);
    expect((await ina.json()).ativo).toBe(false);
    expect((await lista(await pedir('GET', '/meios-pagamento'))).map((m) => m.id)).not.toContain(meio.id);
    expect(
      (await lista(await pedir('GET', '/meios-pagamento?incluirInativos=true'))).map((m) => m.id),
    ).toContain(meio.id);

    const rea = await pedir('POST', `/meios-pagamento/${meio.id}/reativar`);
    expect((await rea.json()).ativo).toBe(true);
  });

  test('HU-06: PUT atualiza, 404 para id inexistente/inválido, DELETE sem uso dá 204', async () => {
    const { pedir } = await montar();
    const criado = await (await pedir('POST', '/meios-pagamento', { nome: 'Pix X', tipo: 'PIX' })).json();
    const put = await pedir('PUT', `/meios-pagamento/${criado.id}`, { nome: 'Pix Y', tipo: 'PIX' });
    expect(put.status).toBe(200);
    expect((await put.json()).nome).toBe('Pix Y');
    expect((await pedir('PUT', '/meios-pagamento/999999999', { nome: 'a', tipo: 'PIX' })).status).toBe(404);
    expect((await pedir('GET', '/meios-pagamento')).status).toBe(200);
    expect((await pedir('DELETE', '/meios-pagamento/abc')).status).toBe(404);
    expect((await pedir('DELETE', `/meios-pagamento/${criado.id}`)).status).toBe(204);
  });

  test('HU-07 #1/#3: responsável novo; nome duplicado 409; em uso não exclui', async () => {
    const { pool, u, pedir } = await montar();
    const mae = await pedir('POST', '/responsaveis', { nome: 'Mãe' });
    expect(mae.status).toBe(201);
    const { id } = await mae.json();
    expect((await lista(await pedir('GET', '/responsaveis'))).map((r) => r.nome)).toContain('Mãe');
    const dup = await pedir('POST', '/responsaveis', { nome: 'mãe' });
    expect(dup.status).toBe(409);
    const corpo = await dup.json();
    expect(corpo.code).toBe('NOME_DUPLICADO');
    expect(corpo.erros[0].campo).toBe('nome');

    const meio = (await lista(await pedir('GET', '/meios-pagamento')))[0] as Item;
    await inserirLancamentoDireto(pool, u.id, { meioId: meio.id, responsavelId: id });
    expect((await pedir('DELETE', `/responsaveis/${id}`)).status).toBe(409);
    const ina = await pedir('POST', `/responsaveis/${id}/inativar`);
    expect(ina.status).toBe(200);
    expect((await ina.json()).ativo).toBe(false);
  });

  test('HU-07 #2: titular não é excluído nem inativado, mas pode ser renomeado', async () => {
    const { pedir } = await montar();
    const titular = (await lista(await pedir('GET', '/responsaveis'))).find((r) => r.titular) as Item;
    const del = await pedir('DELETE', `/responsaveis/${titular.id}`);
    expect(del.status).toBe(422);
    const corpo = await del.json();
    expect(corpo.code).toBe('TITULAR_PROTEGIDO');
    expect(corpo.detail).toBe('O titular não pode ser excluído nem inativado.');
    expect((await pedir('POST', `/responsaveis/${titular.id}/inativar`)).status).toBe(422);
    const ren = await pedir('PUT', `/responsaveis/${titular.id}`, { nome: 'Ana Renomeada' });
    expect(ren.status).toBe(200);
    expect(await ren.json()).toMatchObject({ nome: 'Ana Renomeada', titular: true });
  });

  test('HU-08 #1/#3: categoria sem grupo; PUT com grupo; grupo inválido 400', async () => {
    const { pedir } = await montar();
    const c = await pedir('POST', '/categorias', { nome: 'Moto' });
    expect(c.status).toBe(201);
    const criada = await c.json();
    expect(criada.grupoOrcamento).toBeNull();
    const put = await pedir('PUT', `/categorias/${criada.id}`, { nome: 'Moto', grupoOrcamento: 'DESEJOS' });
    expect(put.status).toBe(200);
    expect((await put.json()).grupoOrcamento).toBe('DESEJOS');
    const ruim = await pedir('PUT', `/categorias/${criada.id}`, { nome: 'Moto', grupoOrcamento: 'LUXO' });
    expect(ruim.status).toBe(400);
    expect((await pedir('POST', `/categorias/${criada.id}/inativar`)).status).toBe(200);
    expect((await pedir('DELETE', `/categorias/${criada.id}`)).status).toBe(204);
  });

  test('listarCadastrosQuerySchema: incluirInativos inválido é 400', async () => {
    const { pedir } = await montar();
    expect((await pedir('GET', '/categorias?incluirInativos=talvez')).status).toBe(400);
  });

  test('LEM CA-01 e CA-14: lembretes nascem desligados; ligados, o app antigo salva sem os campos e nada muda', async () => {
    const { pedir } = await montar();
    const ler = async () => {
      const p = await (await pedir('GET', '/preferencias')).json();
      return [p.lembrarFaturas, p.lembrarFixos];
    };
    expect(await ler()).toEqual([false, false]);
    const antigo = {
      toleranciaDias: 2,
      fuso: 'America/Campo_Grande',
      modoOrcamento: false,
      incluirTerceirosNoSaldo: false,
      usarLlm: false,
    };
    const put = await pedir('PUT', '/preferencias', { ...antigo, lembrarFaturas: true, lembrarFixos: false });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ lembrarFaturas: true, lembrarFixos: false });
    expect((await pedir('PUT', '/preferencias', antigo)).status).toBe(200);
    expect(await ler()).toEqual([true, false]);
    expect((await pedir('PUT', '/preferencias', { ...antigo, lembrarFixos: true })).status).toBe(200);
    expect(await ler()).toEqual([true, true]);
    expect((await pedir('PUT', '/preferencias', { ...antigo, lembrarFixos: 'sim' })).status).toBe(400);
    expect(await ler()).toEqual([true, true]);
  });

  test('RF-CFG-01: preferências padrão, atualização, fuso e tolerância inválidos', async () => {
    const { pedir } = await montar();
    const lembretes = { lembrarFaturas: false, lembrarFixos: false, lembretesDisponiveis: true };
    const padrao = await pedir('GET', '/preferencias');
    expect(padrao.status).toBe(200);
    expect(await padrao.json()).toEqual({
      toleranciaDias: 2,
      fuso: 'America/Campo_Grande',
      modoOrcamento: false,
      incluirTerceirosNoSaldo: false,
      usarLlm: false,
      convencaoCompetencia: 'FIM_CICLO',
      tetoPorCategoria: false,
      pctNecessidades: 50,
      pctDesejos: 30,
      pctPoupanca: 20,
      ...lembretes,
    });
    const novo = {
      toleranciaDias: 3,
      fuso: 'America/Sao_Paulo',
      modoOrcamento: true,
      incluirTerceirosNoSaldo: true,
      usarLlm: false,
    };
    expect((await pedir('PUT', '/preferencias', novo)).status).toBe(200);
    // Percentuais ausentes mantêm o gravado (50/30/20).
    expect(await (await pedir('GET', '/preferencias')).json()).toEqual({
      ...novo,
      convencaoCompetencia: 'FIM_CICLO',
      tetoPorCategoria: false,
      pctNecessidades: 50,
      pctDesejos: 30,
      pctPoupanca: 20,
      ...lembretes,
    });
    const pcts = { pctNecessidades: 60, pctDesejos: 30, pctPoupanca: 10 };
    expect((await pedir('PUT', '/preferencias', { ...novo, ...pcts })).status).toBe(200);
    expect(await (await pedir('GET', '/preferencias')).json()).toEqual({
      ...novo,
      convencaoCompetencia: 'FIM_CICLO',
      tetoPorCategoria: false,
      ...pcts,
      ...lembretes,
    });
    // Ausentes depois de gravar 60/30/10: mantém 60/30/10.
    expect((await pedir('PUT', '/preferencias', { ...novo, toleranciaDias: 4 })).status).toBe(200);
    expect(await (await pedir('GET', '/preferencias')).json()).toEqual({
      ...novo,
      convencaoCompetencia: 'FIM_CICLO',
      tetoPorCategoria: false,
      ...pcts,
      ...lembretes,
      toleranciaDias: 4,
    });
    // RN-LAN-03: a convenção é editável; ausente mantém a gravada; valor desconhecido é recusado.
    const conv = async () => (await (await pedir('GET', '/preferencias')).json()).convencaoCompetencia;
    expect(
      (await pedir('PUT', '/preferencias', { ...novo, convencaoCompetencia: 'INICIO_CICLO' })).status,
    ).toBe(200);
    expect(await conv()).toBe('INICIO_CICLO');
    expect((await pedir('PUT', '/preferencias', novo)).status).toBe(200);
    expect(await conv()).toBe('INICIO_CICLO');
    expect((await pedir('PUT', '/preferencias', { ...novo, convencaoCompetencia: 'QUALQUER' })).status).toBe(
      400,
    );
    expect(await conv()).toBe('INICIO_CICLO');
    await pedir('PUT', '/preferencias', { ...novo, convencaoCompetencia: 'FIM_CICLO' });
    const soma = await pedir('PUT', '/preferencias', {
      ...novo,
      pctNecessidades: 50,
      pctDesejos: 30,
      pctPoupanca: 30,
    });
    expect(soma.status).toBe(400);
    const corpoSoma = await soma.json();
    expect(corpoSoma.code).toBe('ENTRADA_INVALIDA');
    expect(JSON.stringify(corpoSoma)).toContain('Os percentuais precisam somar 100.');
    for (const limite of [0, 10]) {
      expect((await pedir('PUT', '/preferencias', { ...novo, toleranciaDias: limite })).status).toBe(200);
    }
    const fuso = await pedir('PUT', '/preferencias', { ...novo, fuso: 'Marte/Olimpo' });
    expect(fuso.status).toBe(400);
    expect((await fuso.json()).code).toBe('FUSO_INVALIDO');
    expect((await pedir('PUT', '/preferencias', { ...novo, toleranciaDias: 11 })).status).toBe(400);
    expect((await pedir('PUT', '/preferencias', { ...novo, toleranciaDias: -1 })).status).toBe(400);
  });

  test('TETO CA-08: conta nova nasce sem teto por categoria e o PUT de um app antigo, sem o campo, não muda a escolha', async () => {
    const { pedir } = await montar();
    const ler = async () => (await (await pedir('GET', '/preferencias')).json()) as Record<string, unknown>;
    const { tetoPorCategoria, ...doAppAntigo } = await ler();
    expect(tetoPorCategoria).toBe(false);
    const ligar = await pedir('PUT', '/preferencias', { ...doAppAntigo, tetoPorCategoria: true });
    expect(ligar.status).toBe(200);
    expect(((await ligar.json()) as Record<string, unknown>).tetoPorCategoria).toBe(true);
    expect((await pedir('PUT', '/preferencias', { ...doAppAntigo, toleranciaDias: 5 })).status).toBe(200);
    expect(await ler()).toMatchObject({ tetoPorCategoria: true, toleranciaDias: 5 });
    expect((await pedir('PUT', '/preferencias', { ...doAppAntigo, tetoPorCategoria: 'sim' })).status).toBe(
      400,
    );
    expect((await pedir('PUT', '/preferencias', { ...doAppAntigo, tetoPorCategoria: false })).status).toBe(
      200,
    );
    expect((await ler()).tetoPorCategoria).toBe(false);
  });

  test('sem Authorization toda rota responde 401 NAO_AUTENTICADO', async () => {
    const { pedir } = await montar();
    const rotas: [string, string, unknown?][] = [];
    for (const r of ['meios-pagamento', 'responsaveis', 'categorias']) {
      rotas.push(['GET', `/${r}`], ['POST', `/${r}`, { nome: 'x', tipo: 'PIX' }]);
      rotas.push(['PUT', `/${r}/1`, { nome: 'x', tipo: 'PIX' }], ['DELETE', `/${r}/1`]);
      rotas.push(['POST', `/${r}/1/inativar`], ['POST', `/${r}/1/reativar`]);
    }
    rotas.push(['GET', '/preferencias'], ['PUT', '/preferencias', {}]);
    for (const [m, c, corpo] of rotas) {
      const res = await pedir(m, c, corpo, false);
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe('NAO_AUTENTICADO');
    }
  });
});
