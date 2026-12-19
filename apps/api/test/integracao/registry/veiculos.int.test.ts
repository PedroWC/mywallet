import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { inserirLancamentoDireto } from '../../support/lancamentos';
import { executar, obterBancoDeTeste } from '../../support/postgres';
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
  const pedir = (metodo: string, caminho: string, corpo?: unknown) =>
    app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.78',
        Authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
  return { pool, u, pedir };
}

type Item = { id: number; nome: string; ativo: boolean; combustivelPadrao: string };
const lista = async (res: Response) => ((await res.json()) as { itens: Item[] }).itens;

describe('Veículos (funcionalidade 8, F1)', () => {
  test('CA-01: cria o veículo (201, padrão GASOLINA) e ele aparece na lista; nome repetido, com outra caixa, é 409', async () => {
    const { pedir } = await montar();
    const res = await pedir('POST', '/veiculos', { nome: 'Civic' });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ nome: 'Civic', combustivelPadrao: 'GASOLINA', ativo: true });
    expect((await lista(await pedir('GET', '/veiculos'))).map((v) => v.nome)).toEqual(['Civic']);

    const dup = await pedir('POST', '/veiculos', { nome: 'cIVIC', combustivelPadrao: 'ETANOL' });
    expect(dup.status).toBe(409);
    expect((await dup.json()).code).toBe('NOME_DUPLICADO');
  });

  test('combustível padrão inválido é 400; PUT atualiza nome e combustível', async () => {
    const { pedir } = await montar();
    expect((await pedir('POST', '/veiculos', { nome: 'X', combustivelPadrao: 'LENHA' })).status).toBe(400);
    const { id } = await (await pedir('POST', '/veiculos', { nome: 'Gol' })).json();
    const put = await pedir('PUT', `/veiculos/${id}`, { nome: 'Gol 1.0', combustivelPadrao: 'ETANOL' });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ nome: 'Gol 1.0', combustivelPadrao: 'ETANOL' });
  });

  test('inativar some da lista padrão e reativar volta', async () => {
    const { pedir } = await montar();
    const { id } = await (await pedir('POST', '/veiculos', { nome: 'Fusca' })).json();
    expect((await (await pedir('POST', `/veiculos/${id}/inativar`)).json()).ativo).toBe(false);
    expect((await lista(await pedir('GET', '/veiculos'))).map((v) => v.id)).not.toContain(id);
    expect((await lista(await pedir('GET', '/veiculos?incluirInativos=true'))).map((v) => v.id)).toContain(
      id,
    );
    expect((await (await pedir('POST', `/veiculos/${id}/reativar`)).json()).ativo).toBe(true);
  });

  test('CA-02: com abastecimento a exclusão é 409 CADASTRO_EM_USO e oferece inativar; sem abastecimento é 204', async () => {
    const { pool, u, pedir } = await montar();
    const { id } = await (await pedir('POST', '/veiculos', { nome: 'Corolla' })).json();
    const vazio = await (await pedir('POST', '/veiculos', { nome: 'Sem uso' })).json();
    const meio = (await (await pedir('GET', '/meios-pagamento')).json()).itens[0] as { id: number };
    const resp = (await (await pedir('GET', '/responsaveis')).json()).itens[0] as { id: number };
    const lanc = await inserirLancamentoDireto(pool, u.id, { meioId: meio.id, responsavelId: resp.id });
    await executar(
      pool,
      `INSERT INTO abastecimento (lancamento_id, usuario_id, veiculo_id, odometro_km, preco_litro, litros, combustivel)
       VALUES (:lanc, :u, :v, 45000, 5.899, 33.904, 'GASOLINA')`,
      { lanc, u: u.id, v: id },
    );

    const del = await pedir('DELETE', `/veiculos/${id}`);
    expect(del.status).toBe(409);
    expect((await del.json()).code).toBe('CADASTRO_EM_USO');
    expect((await pedir('POST', `/veiculos/${id}/inativar`)).status).toBe(200);
    expect((await pedir('DELETE', `/veiculos/${vazio.id}`)).status).toBe(204);
  });

  test('categoria de combustível: o campo é gravado, devolvido e editável (padrão false)', async () => {
    const { pedir } = await montar();
    const comum = await (await pedir('POST', '/categorias', { nome: 'Pet' })).json();
    expect(comum.combustivel).toBe(false);
    const gas = await (await pedir('POST', '/categorias', { nome: 'Gasolina', combustivel: true })).json();
    expect(gas.combustivel).toBe(true);
    const put = await pedir('PUT', `/categorias/${gas.id}`, { nome: 'Gasolina', combustivel: false });
    expect((await put.json()).combustivel).toBe(false);
  });

  test('sem token responde 401', async () => {
    const app = await criarAppDeTeste();
    const res = await app.request('/api/v1/veiculos', { headers: { 'X-Real-IP': '198.51.100.79' } });
    expect(res.status).toBe(401);
  });
});
