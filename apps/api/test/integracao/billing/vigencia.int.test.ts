import { afterEach, describe, expect, test } from 'bun:test';
import { montarCobranca, restaurarCobranca } from '../../support/billing';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import type { UsuarioDeTeste } from '../../support/usuarios';

type Montagem = Awaited<ReturnType<typeof montarCobranca>>;
const naLista = async (m: Montagem, u: UsuarioDeTeste) => {
  const r = await m.como(m.admin, 'GET', '/admin/usuarios');
  const itens = r.corpo.itens as { id: string; assinatura: Record<string, unknown> }[];
  return itens.find((i) => i.id === String(u.id))?.assinatura as Record<string, unknown> & {
    plano: { id: string; codigo: string };
  };
};
const emTeste = (m: Montagem, u: UsuarioDeTeste, ate: string) =>
  executar(
    m.pool,
    `UPDATE assinatura SET plano_id = :p, origem = 'TESTE', gratis_ate = :a, fim_em = :a, plano_apos_fim_id = :g,
            teste_usado_em = now() WHERE usuario_id = :u`,
    { p: m.planos.pessoal, g: m.planos.gratuito, a: ate, u: u.id },
  );
const alterar = (m: Montagem, u: UsuarioDeTeste, corpo: object) =>
  m.como(m.admin, 'PUT', `/admin/usuarios/${u.id}/assinatura`, {
    planoId: m.planos.pessoal,
    status: 'ATIVA',
    limitesExtra: {},
    motivo: 'teste',
    ...corpo,
  });

describe('T2-O7 vigência (B5, RN-COB-02, RN-COB-03, RN-PLA-06)', () => {
  afterEach(async () => restaurarCobranca((await obterBancoDeTeste()).pool));

  test('T2-O7 CA-V03: na carência o plano continua; depois dela vale o Gratuito, sem rotina e sem apagar nada', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    expect((await m.pagar(u)).status).toBe(201);
    expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({
      plano: { codigo: 'PESSOAL' },
      origem: 'PAGA',
      pagoAte: '2026-04-10T15:00:00.000Z',
      emCarencia: false,
    });
    m.relogio.definir('2026-04-16T15:00:00Z');
    expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({
      plano: { codigo: 'PESSOAL' },
      emCarencia: true,
    });
    m.relogio.definir('2026-04-17T15:00:00Z');
    expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({
      plano: { codigo: 'GRATUITO' },
      origem: 'PADRAO',
      emCarencia: false,
      pagoAte: null,
    });
    const cobrancas = await consultar(m.pool, 'SELECT id FROM cobranca WHERE usuario_id = :u', { u: u.id });
    expect(cobrancas).toHaveLength(1);
  });

  test('T2-O7 CA-V04: de volta ao Gratuito e acima do limite, não cria; edita, consulta e exporta', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await m.pagar(u);
    const ids: number[] = [];
    for (let i = 0; i < 21; i++) {
      const r = await m.como(u, 'POST', '/etiquetas', { nome: `e${i}` });
      expect(r.status).toBe(201);
      ids.push(r.corpo.id as number);
    }
    m.relogio.definir('2026-05-01T00:00:00Z');
    const nova = await m.como(u, 'POST', '/etiquetas', { nome: 'mais uma' });
    expect([nova.status, nova.corpo.code]).toEqual([422, 'COTA_EXCEDIDA']);
    expect((await m.como(u, 'PATCH', `/etiquetas/${ids[0]}`, { nome: 'editada' })).status).toBe(200);
    expect(((await m.como(u, 'GET', '/etiquetas')).corpo.itens as unknown[]).length).toBe(21);
    const exportacao = await m.como(u, 'GET', '/eu/exportacao');
    expect(exportacao.status).toBe(200);
  });

  test('T2-O7 CA-V05: com plano pago em vigor, trocar plano ou dar cortesia é recusado; cota extra e situação mudam', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await m.pagar(u);
    const antes = await m.conta(u);
    for (const corpo of [{ planoId: m.planos.gratuito }, { cortesia: { ate: '2026-06-01T00:00:00Z' } }]) {
      const r = await alterar(m, u, corpo);
      expect([r.status, r.corpo.code]).toEqual([422, 'ASSINATURA_COM_COBRANCA']);
    }
    expect((await alterar(m, u, { limitesExtra: { etiquetas: 500 }, cortesia: null })).status).toBe(204);
    expect(await m.conta(u)).toEqual(antes);
    expect((await m.como(u, 'GET', '/eu/plano')).corpo.limites).toMatchObject({ etiquetas: 500 });
  });

  test('T2-O7 CA-V07: mudar só a cota extra de quem tem teste vencido não dá o plano pago', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await emTeste(m, u, '2026-03-01T00:00:00Z');
    const visto = await naLista(m, u);
    expect(visto.plano.codigo).toBe('GRATUITO');
    // A tela reenvia o plano que a lista mostrou.
    const r = await alterar(m, u, { planoId: Number(visto.plano.id), limitesExtra: { etiquetas: 30 } });
    expect(r.status).toBe(204);
    expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject({
      plano: { codigo: 'GRATUITO' },
      limites: { etiquetas: 30 },
    });
  });

  test('T2-O7 CA-V07: mudar só a cota extra de quem está em teste mantém o prazo do teste', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await emTeste(m, u, '2026-03-20T00:00:00Z');
    expect((await alterar(m, u, { limitesExtra: { etiquetas: 30 } })).status).toBe(204);
    expect((await m.conta(u)).FIM_EM).toEqual(new Date('2026-03-20T00:00:00Z'));
    m.relogio.definir('2026-03-21T00:00:00Z');
    expect((await m.como(u, 'GET', '/eu/plano')).corpo.plano).toMatchObject({ codigo: 'GRATUITO' });
  });

  test('T2-O7 CA-V08: "Meu plano", a exportação e a lista do admin dizem "paga", nunca cortesia', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await m.pagar(u);
    const esperado = { origem: 'PAGA', cortesiaAte: null, pagoAte: '2026-04-10T15:00:00.000Z' };
    expect((await m.como(u, 'GET', '/eu/plano')).corpo).toMatchObject(esperado);
    expect(await naLista(m, u)).toMatchObject(esperado);
    const exportado = (await m.como(u, 'GET', '/eu/exportacao')).corpo.dados as { assinatura: object[] };
    expect(exportado.assinatura[0]).toMatchObject(esperado);
  });

  test('T2-O7 CA-V01: a cortesia gravada pela versão anterior da API é respeitada pelo primeiro pagamento', async () => {
    const m = await montarCobranca();
    const u = await m.pessoa();
    await executar(
      m.pool,
      `UPDATE assinatura SET plano_id = :p, fim_em = '2026-03-20T00:00:00Z', plano_apos_fim_id = :g WHERE usuario_id = :u`,
      { p: m.planos.pessoal, g: m.planos.gratuito, u: u.id },
    );
    await m.pagar(u);
    expect(await m.conta(u)).toMatchObject({
      ORIGEM: 'PAGA',
      GRATIS_ATE: new Date('2026-03-20T00:00:00Z'),
      PAGO_ATE: new Date('2026-04-20T00:00:00Z'),
    });
  });
});
