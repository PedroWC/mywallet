import { afterEach, describe, expect, test } from 'bun:test';
import { FORNECEDOR_DE_TESTE, montarCobranca, restaurarCobranca } from '../../support/billing';
import { definirPlanoPadrao, pedir } from '../../support/cadastro';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';

const CONFIG = { vendaAtiva: true, diasTeste: 14, planoTesteId: null, diasCarencia: 7 };

describe('T2-O7 condições de venda (D-13, RN-COB-01)', () => {
  afterEach(async () => restaurarCobranca((await obterBancoDeTeste()).pool));

  test('T2-O7 CA-D01: faltando qualquer condição, a venda não liga e a resposta diz o que falta', async () => {
    const m = await montarCobranca({ gateway: null, fornecedor: null });
    m.mail.disponivel = false;
    await definirPlanoPadrao(m.pool, 'FUNDADOR');
    await executar(m.pool, 'UPDATE plano SET preco_mensal = NULL', {});
    const r = await m.como(m.admin, 'PUT', '/admin/cobranca', CONFIG);
    expect([r.status, r.corpo.code]).toEqual([422, 'VENDA_INDISPONIVEL']);
    expect(r.corpo.faltas).toEqual(['GATEWAY', 'SMTP', 'FORNECEDOR', 'PLANO_PADRAO', 'PRECO']);
    expect((await m.como(m.admin, 'GET', '/admin/cobranca')).corpo).toMatchObject({ vendaAtiva: false });
  });

  test('T2-O7 CA-D01: com tudo pronto liga, audita e o que faltar depois a desliga na prática', async () => {
    const m = await montarCobranca();
    const r = await m.como(m.admin, 'PUT', '/admin/cobranca', { ...CONFIG, planoTesteId: m.planos.pessoal });
    expect(r.corpo).toMatchObject({ vendaAtiva: true, vendaEfetiva: true, faltas: [] });
    const auditoria = await consultar(
      m.pool,
      "SELECT id FROM auditoria WHERE acao = 'COBRANCA_CONFIGURADA' AND ator_id = :a",
      { a: m.admin.id },
    );
    expect(auditoria).toHaveLength(1);
    expect((await pedir(m.app, 'GET', '/planos')).corpo).toMatchObject({
      vendaAtiva: true,
      diasTeste: 14,
      fornecedor: FORNECEDOR_DE_TESTE,
      planos: [
        { nome: 'Gratuito', precoMensalCentavos: null },
        { nome: 'Pessoal', precoMensalCentavos: 1990 },
      ],
    });
    m.mail.disponivel = false;
    expect((await m.como(m.admin, 'GET', '/admin/cobranca')).corpo).toMatchObject({
      vendaAtiva: true,
      vendaEfetiva: false,
      faltas: ['SMTP'],
    });
  });

  test('T2-O7 CA-X03: com a venda desligada, a rota pública não mostra preço nem quem vende', async () => {
    const m = await montarCobranca();
    expect((await pedir(m.app, 'GET', '/planos')).corpo).toEqual({
      vendaAtiva: false,
      diasTeste: null,
      planos: [],
      fornecedor: null,
    });
  });

  test('T2-O7 CA-T01: o plano do teste não pode ser o padrão', async () => {
    const m = await montarCobranca();
    const r = await m.como(m.admin, 'PUT', '/admin/cobranca', {
      ...CONFIG,
      vendaAtiva: false,
      planoTesteId: m.planos.gratuito,
    });
    expect([r.status, r.corpo.code]).toEqual([422, 'PLANO_DE_TESTE_INVALIDO']);
  });

  test('T2-O7 CA-H01: cada pessoa vê só as próprias cobranças; sem login, 401; o admin filtra', async () => {
    const m = await montarCobranca();
    const [a, b] = [await m.pessoa(), await m.pessoa()];
    await m.pagar(a, { observacao: 'só para o admin' });
    await m.pagar(a);
    await m.pagar(b);
    const daA = (await m.como(a, 'GET', '/eu/cobrancas?limite=1')).corpo as {
      itens: object[];
      proximo: string;
    };
    expect(daA.itens).toHaveLength(1);
    const resto = (await m.como(a, 'GET', `/eu/cobrancas?limite=1&antesDe=${daA.proximo}`)).corpo;
    expect(resto).toMatchObject({ itens: [{ meio: 'MANUAL' }], proximo: null });
    expect(JSON.stringify(resto)).not.toContain('observacao');
    expect((await m.como(b, 'GET', '/eu/cobrancas')).corpo.itens).toHaveLength(1);
    expect((await pedir(m.app, 'GET', '/eu/cobrancas')).status).toBe(401);
    const admin = await m.como(m.admin, 'GET', `/admin/cobrancas?usuarioId=${b.id}&status=PAGA`);
    expect(admin.corpo.itens).toMatchObject([{ usuario: { id: String(b.id) } }]);
  });
});
