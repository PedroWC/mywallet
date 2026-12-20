import { describe, expect, test } from 'bun:test';
import type {
  LancamentoDto,
  ParcelamentoDetalheDto,
  ParcelamentoDto,
  ParcelasAVencerDto,
  PreviaParcelamentoDto,
} from '@extrato/shared';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { sha256Hex } from '../../../src/infra/sha256';
import { AtualizarParcelamento } from '../../../src/modules/ledger/application/atualizar-parcelamento';
import { CancelarParcelamento } from '../../../src/modules/ledger/application/cancelar-parcelamento';
import { CriarParcelamento } from '../../../src/modules/ledger/application/criar-parcelamento';
import type { DepsLedger } from '../../../src/modules/ledger/application/deps';
import {
  FaturaFechadaSempreAberta,
  SemVinculoFatura,
} from '../../../src/modules/ledger/application/fatura-gateways';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-postgres';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import { guardaDeTeste } from '../../support/guarda';
import { inserirLancamentoDireto } from '../../support/lancamentos';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/postgres';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Ledger = Awaited<ReturnType<typeof montarLedger>>;

/** Relógio em 2026-08-15 (competência atual 2026-08). */
async function montar() {
  const l = await montarLedger();
  l.relogio.definir('2026-08-15T15:00:00Z');
  return l;
}

const entrada = (l: Ledger, extra: Record<string, unknown> = {}) => ({
  estabelecimento: 'Geladeira',
  valorParcela: 11247,
  totalParcelas: 4,
  dataCompra: '2026-06-25',
  meioPagamentoId: l.credito,
  responsavelId: l.titular,
  ...extra,
});

const criar = async (l: Ledger, extra: Record<string, unknown> = {}) =>
  corpo<ParcelamentoDetalheDto>(await l.pedir('POST', '/parcelamentos', entrada(l, extra)));

const contarParcelas = (l: Ledger) =>
  l.contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u AND parcelamento_id IS NOT NULL', {
    u: l.u.id,
  });

type Repos = ReturnType<typeof criarRepositoriosLedger>;

/** Deps reais com um ajuste nos repositórios (falha injetada) para os testes de rollback (RNF-20). */
function depsCom(
  l: Ledger,
  ajustar: (repos: Repos) => void,
): DepsLedger<Parameters<typeof criarRepositoriosLedger>[0]> {
  return {
    guarda: guardaDeTeste,
    repos: (cx, usuarioId) => {
      const repos = criarRepositoriosLedger(cx, usuarioId);
      ajustar(repos);
      return repos;
    },
    cadastros: (cx, usuarioId) => criarConsultaCadastros(criarRepositoriosRegistry(cx, usuarioId)),
    faturaFechada: () => new FaturaFechadaSempreAberta(),
    vinculoFatura: () => new SemVinculoFatura(),
    relogio: l.relogio,
    sha256: sha256Hex,
  };
}

const fotografia = async (l: Ledger, id: number) => ({
  parcelamento: await consultar(
    l.pool,
    'SELECT valor_parcela, responsavel_id, categoria_id, cancelado_em FROM parcelamento WHERE id = :id',
    { id },
  ),
  parcelas: await consultar(
    l.pool,
    `SELECT id, parcela_numero, valor, categoria_id FROM lancamento
     WHERE parcelamento_id = :id ORDER BY parcela_numero`,
    { id },
  ),
});

describe('HTTP de parcelamentos (HU-15, UC-08)', () => {
  test('HU-15 #1: prévia (11247 x 4) não grava; POST cria 4 parcelas numeradas', async () => {
    const l = await montar();
    const res = await l.pedir('POST', '/parcelamentos/previa', entrada(l));
    expect(res.status).toBe(200);
    const previa = await corpo<PreviaParcelamentoDto>(res);
    expect(previa.valorTotal).toBe(44988);
    expect(previa.primeiraCompetencia).toBe('2026-07');
    expect(previa.parcelas.map((p) => p.competencia)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10']);
    expect(await contarParcelas(l)).toBe(0);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM parcelamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(0);

    const post = await l.pedir('POST', '/parcelamentos', entrada(l));
    expect(post.status).toBe(201);
    const d = await corpo<ParcelamentoDetalheDto>(post);
    expect(d.valorTotal).toBe(44988);
    expect(d.parcelas.map((p) => p.parcela)).toEqual(
      [1, 2, 3, 4].map((numero) => ({
        parcelamentoId: d.id,
        numero,
        total: 4,
      })),
    );
    expect(d.cancelado).toBe(false);
  });

  test('HU-15 #2: a parcela 4/4 aparece em 2026-10', async () => {
    const l = await montar();
    const d = await criar(l);
    const { itens } = await corpo<{ itens: LancamentoDto[] }>(
      await l.pedir('GET', '/lancamentos?competencia=2026-10'),
    );
    expect(itens.map((i) => i.parcela)).toEqual([{ parcelamentoId: d.id, numero: 4, total: 4 }]);
  });

  test('HU-15 #3 / Review Focus 5: cancelar remove só a futura não conferida; 2º cancelamento é 409', async () => {
    const l = await montar();
    const d = await criar(l);
    await consultar(
      l.pool,
      'UPDATE lancamento SET conferido = true WHERE parcelamento_id = :id AND parcela_numero = 3',
      {
        id: d.id,
      },
    );
    const res = await l.pedir('POST', `/parcelamentos/${d.id}/cancelar`);
    expect(res.status).toBe(200);
    const c = await corpo<ParcelamentoDetalheDto>(res);
    expect(c.cancelado).toBe(true);
    expect(c.parcelas.map((p) => p.competencia)).toEqual(['2026-07', '2026-08', '2026-09']);
    const de = await l.pedir('POST', `/parcelamentos/${d.id}/cancelar`);
    expect(de.status).toBe(409);
    expect((await corpo<{ code: string }>(de)).code).toBe('PARCELAMENTO_CANCELADO');
    const lista = await corpo<{ itens: ParcelamentoDto[] }>(await l.pedir('GET', '/parcelamentos'));
    expect(lista.itens.map((i) => [i.id, i.cancelado])).toEqual([[d.id, true]]);
  });

  test('HU-15 #4: PUT altera só a parcela futura não conferida e a linha do parcelamento', async () => {
    const l = await montar();
    const d = await criar(l);
    await consultar(
      l.pool,
      'UPDATE lancamento SET conferido = true WHERE parcelamento_id = :id AND parcela_numero = 3',
      {
        id: d.id,
      },
    );
    const res = await l.pedir('PUT', `/parcelamentos/${d.id}`, {
      valorParcela: 12000,
      responsavelId: l.titular,
      categoriaId: l.mercado,
    });
    expect(res.status).toBe(200);
    const u = await corpo<ParcelamentoDetalheDto>(res);
    expect(u.valorParcela).toBe(12000);
    expect(u.parcelas.map((p) => p.valor)).toEqual([11247, 11247, 11247, 12000]);
    expect(u.parcelas.map((p) => p.categoria?.id ?? null)).toEqual([null, null, null, l.mercado]);
    expect(u.parcelasRestantes).toBe(3);
    expect(u.valorRestante).toBe(11247 * 2 + 12000);

    await l.pedir('POST', `/parcelamentos/${d.id}/cancelar`);
    const dep = await l.pedir('PUT', `/parcelamentos/${d.id}`, {
      valorParcela: 1,
      responsavelId: l.titular,
      categoriaId: null,
    });
    expect(dep.status).toBe(409);
    expect((await corpo<{ code: string }>(dep)).code).toBe('PARCELAMENTO_CANCELADO');
  });

  test('fatura fechada: PUT e cancelar não tocam parcela em fatura fechada (RN-LAN-09)', async () => {
    const l = await montarLedger({
      faturaFechada: (cx, usuarioId) => {
        const ehTerceira = async (id: number) => {
          const [r] = await consultar<{ N: number }>(
            cx,
            `SELECT COUNT(*) AS n FROM lancamento WHERE id = :id AND usuario_id = :u AND parcela_numero = 3`,
            { id, u: usuarioId },
          );
          return (r?.N ?? 0) > 0;
        };
        const varios = async (ids: number[]) => {
          const fechados = new Set<number>();
          for (const id of ids) if (await ehTerceira(id)) fechados.add(id);
          return fechados;
        };
        return { emFaturaFechada: ehTerceira, emFaturaFechadaVarios: varios, travarEVerificar: varios };
      },
    });
    l.relogio.definir('2026-08-15T15:00:00Z');
    const d = await criar(l);
    await l.pedir('PUT', `/parcelamentos/${d.id}`, {
      valorParcela: 12000,
      responsavelId: l.titular,
      categoriaId: null,
    });
    const c = await corpo<ParcelamentoDetalheDto>(await l.pedir('POST', `/parcelamentos/${d.id}/cancelar`));
    expect(c.parcelas.map((p) => [p.parcela?.numero, p.valor])).toEqual([
      [1, 11247],
      [2, 11247],
      [3, 11247],
    ]);
  });

  test('RF-PAR-04: a-vencer agrega por competência (atual inclusive) e vem antes de /:id', async () => {
    const l = await montar();
    await criar(l);
    await criar(l, { estabelecimento: 'TV', valorParcela: 5000, totalParcelas: 3, dataCompra: '2026-08-01' });
    const res = await l.pedir('GET', '/parcelamentos/a-vencer');
    expect(res.status).toBe(200);
    const itens = ['2026-08', '2026-09', '2026-10'].map((competencia) => ({
      competencia,
      quantidade: 2,
      total: 11247 + 5000,
    }));
    expect((await corpo<ParcelasAVencerDto>(res)).itens).toEqual(itens);
  });

  test('GET /parcelamentos e /:id: lista, detalhe e total', async () => {
    const l = await montar();
    const d = await criar(l);
    const lista = await corpo<{ itens: ParcelamentoDto[] }>(await l.pedir('GET', '/parcelamentos'));
    expect(lista.itens).toHaveLength(1);
    expect(lista.itens[0]).toMatchObject({
      id: d.id,
      valorTotal: 44988,
      parcelasRestantes: 3,
      cancelado: false,
    });
    const det = await corpo<ParcelamentoDetalheDto>(await l.pedir('GET', `/parcelamentos/${d.id}`));
    expect(det.parcelas).toHaveLength(4);
    expect((await l.pedir('GET', '/parcelamentos/abc')).status).toBe(404);
  });

  test('UC-08 E1: 121 parcelas é 400 com a mensagem do schema', async () => {
    const l = await montar();
    const res = await l.pedir('POST', '/parcelamentos', entrada(l, { totalParcelas: 121 }));
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain('Use de 2 a 120 parcelas.');
  });

  test('RN-CAD-05 / RN-ISO-02: meio inativo é 422 e categoria de outro usuário é 404', async () => {
    const l = await montar();
    const b = await l.novoUsuario('Bruno Parcelas');
    const alheia = await l.pedir('POST', '/parcelamentos', entrada(l, { categoriaId: b.mercado }));
    expect(alheia.status).toBe(404);
    await l.pedir('POST', `/meios-pagamento/${l.credito}/inativar`);
    expect((await l.pedir('POST', '/parcelamentos', entrada(l))).status).toBe(422);
    expect((await l.pedir('POST', '/parcelamentos/previa', entrada(l))).status).toBe(422);
  });

  test('RNF-20: falha na 3ª parcela desfaz parcelamento e parcelas', async () => {
    const l = await montar();
    const uow = new UnitOfWorkPostgres(l.pool);
    const deps: DepsLedger<Parameters<typeof criarRepositoriosLedger>[0]> = {
      guarda: guardaDeTeste,
      repos: (cx, usuarioId) => {
        const repos = criarRepositoriosLedger(cx, usuarioId);
        let chamadas = 0;
        const original = repos.lancamentos.inserir.bind(repos.lancamentos);
        repos.lancamentos.inserir = async (d) => {
          if (++chamadas === 3) throw new Error('falha simulada');
          return original(d);
        };
        return repos;
      },
      cadastros: (cx, usuarioId) => criarConsultaCadastros(criarRepositoriosRegistry(cx, usuarioId)),
      faturaFechada: () => new FaturaFechadaSempreAberta(),
      vinculoFatura: () => new SemVinculoFatura(),
      relogio: l.relogio,
      sha256: sha256Hex,
    };
    await expect(
      new CriarParcelamento(uow, deps).rodar(
        {
          dados: {
            estabelecimento: 'Geladeira',
            valorParcela: 11247,
            totalParcelas: 4,
            dataCompra: '2026-06-25',
            meioPagamentoId: l.credito,
            responsavelId: l.titular,
            categoriaId: null,
            primeiraCompetencia: null,
          },
          chaveIdempotencia: null,
        },
        { usuarioId: l.u.id, papel: 'USER', requestId: 'teste' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await contarParcelas(l)).toBe(0);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM parcelamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(0);
  });

  test('revisão final #10: primeira competência 13 meses à frente é 422; estabelecimento "-" é 400', async () => {
    const l = await montar();
    const longe = await l.pedir('POST', '/parcelamentos', entrada(l, { primeiraCompetencia: '2027-09' }));
    expect(longe.status).toBe(422);
    expect((await corpo<{ code: string }>(longe)).code).toBe('COMPETENCIA_MUITO_FUTURA');
    expect(
      (await l.pedir('POST', '/parcelamentos', entrada(l, { primeiraCompetencia: '2027-08' }))).status,
    ).toBe(201);
    const vazio = await l.pedir('POST', '/parcelamentos/previa', entrada(l, { estabelecimento: '-' }));
    expect(vazio.status).toBe(400);
    expect((await corpo<{ code: string }>(vazio)).code).toBe('ENTRADA_INVALIDA');
  });

  test('RNF-20: falha na 2ª parcela ao editar desfaz tudo', async () => {
    const l = await montar();
    const d = await criar(l);
    const antes = await fotografia(l, d.id);
    const deps = depsCom(l, (repos) => {
      let chamadas = 0;
      const original = repos.lancamentos.atualizarParcela.bind(repos.lancamentos);
      repos.lancamentos.atualizarParcela = async (id, v) => {
        if (++chamadas === 2) throw new Error('falha simulada');
        return original(id, v);
      };
    });
    await expect(
      new AtualizarParcelamento(new UnitOfWorkPostgres(l.pool), deps).rodar(
        { id: d.id, dados: { valorParcela: 12000, responsavelId: l.titular, categoriaId: l.mercado } },
        { usuarioId: l.u.id, papel: 'USER', requestId: 'teste' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await fotografia(l, d.id)).toEqual(antes);
  });

  test('RNF-20: falha ao marcar o cancelamento desfaz a remoção das parcelas', async () => {
    const l = await montar();
    const d = await criar(l);
    const antes = await fotografia(l, d.id);
    const deps = depsCom(l, (repos) => {
      repos.parcelamentos.marcarCancelado = async () => {
        throw new Error('falha simulada');
      };
    });
    await expect(
      new CancelarParcelamento(new UnitOfWorkPostgres(l.pool), deps).rodar(
        { id: d.id },
        { usuarioId: l.u.id, papel: 'USER', requestId: 'teste' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await fotografia(l, d.id)).toEqual(antes);
    expect(await contarParcelas(l)).toBe(4);
  });

  test('revisão final #16 / RN-ISO: mesma Idempotency-Key em dois usuários cria dois parcelamentos', async () => {
    const l = await montar();
    const b = await l.novoUsuario('Bruno Chave');
    const h = { 'Idempotency-Key': 'chave-parcelas-iso-0001' };
    const ra = await l.pedir('POST', '/parcelamentos', entrada(l), h);
    const rb = await b.pedir(
      'POST',
      '/parcelamentos',
      { ...entrada(l), meioPagamentoId: b.contaPropria, responsavelId: b.titular },
      h,
    );
    expect([ra.status, rb.status]).toEqual([201, 201]);
    expect(rb.headers.get('Idempotency-Replayed')).toBeNull();
    const da = await corpo<ParcelamentoDetalheDto>(ra);
    const db = await corpo<ParcelamentoDetalheDto>(rb);
    expect(da.id).not.toBe(db.id);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM parcelamento WHERE usuario_id = :u', { u: b.u.id }),
    ).toBe(1);
  });

  test('revisão final #16: replay depois de cancelar (1ª parcela removida) é 404', async () => {
    const l = await montar();
    const h = { 'Idempotency-Key': 'chave-parcelas-cancel-0001' };
    // Compra depois do fechamento (10): todas as parcelas são futuras e o cancelamento remove a 1ª.
    const futura = entrada(l, { dataCompra: '2026-08-20' });
    const r1 = await l.pedir('POST', '/parcelamentos', futura, h);
    expect(r1.status).toBe(201);
    const d = await corpo<ParcelamentoDetalheDto>(r1);
    const c = await corpo<ParcelamentoDetalheDto>(await l.pedir('POST', `/parcelamentos/${d.id}/cancelar`));
    expect(c.parcelas).toHaveLength(0);
    const r2 = await l.pedir('POST', '/parcelamentos', futura, h);
    expect(r2.status).toBe(404);
    expect((await corpo<{ code: string }>(r2)).code).toBe('RECURSO_NAO_ENCONTRADO');
  });
});

describe('PUT /lancamentos/:id/categoria (RF-LAN-14)', () => {
  test('conferido segue conferido; categoria inativa é 422; categoria de outro usuário é 404 igual ao inexistente', async () => {
    const l = await montar();
    const id = await inserirLancamentoDireto(l.pool, l.u.id, {
      meioId: l.contaPropria,
      responsavelId: l.titular,
      conferido: true,
    });
    const ok = await l.pedir('PUT', `/lancamentos/${id}/categoria`, { categoriaId: l.mercado });
    expect(ok.status).toBe(200);
    const dto = await corpo<LancamentoDto>(ok);
    expect(dto.categoria?.id).toBe(l.mercado);
    expect(dto.conferido).toBe(true);

    await l.pedir('POST', `/categorias/${l.restaurantes}/inativar`);
    const inativa = await l.pedir('PUT', `/lancamentos/${id}/categoria`, { categoriaId: l.restaurantes });
    expect(inativa.status).toBe(422);
    expect((await corpo<{ code: string }>(inativa)).code).toBe('CADASTRO_INATIVO');

    const b = await l.novoUsuario('Bruno Categoria');
    const alheia = await l.pedir('PUT', `/lancamentos/${id}/categoria`, { categoriaId: b.mercado });
    const nada = await l.pedir('PUT', `/lancamentos/${id}/categoria`, { categoriaId: 999_999_999 });
    expect(alheia.status).toBe(404);
    const { request_id: _a, ...ca } = await corpo<Record<string, unknown>>(alheia);
    const { request_id: _b, ...cn } = await corpo<Record<string, unknown>>(nada);
    expect(ca).toEqual(cn);
  });

  test('RNF-21: Idempotency-Key repetida devolve o mesmo parcelamento e cria uma vez só', async () => {
    const l = await montar();
    const h = { 'Idempotency-Key': 'chave-parcelas-0001' };
    const r1 = await l.pedir('POST', '/parcelamentos', entrada(l), h);
    expect(r1.status).toBe(201);
    expect(r1.headers.get('Idempotency-Replayed')).toBeNull();
    const d1 = await corpo<ParcelamentoDetalheDto>(r1);
    const r2 = await l.pedir('POST', '/parcelamentos', entrada(l), h);
    expect(r2.status).toBe(201);
    expect(r2.headers.get('Idempotency-Replayed')).toBe('true');
    expect((await corpo<ParcelamentoDetalheDto>(r2)).id).toBe(d1.id);
    expect(await contarParcelas(l)).toBe(4);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM parcelamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(1);
  });

  test('RNF-21: dois POST simultâneos com a mesma chave criam um parcelamento só', async () => {
    const l = await montar();
    const h = { 'Idempotency-Key': 'chave-parcelas-0002' };
    const [a, b] = await Promise.all([
      l.pedir('POST', '/parcelamentos', entrada(l), h),
      l.pedir('POST', '/parcelamentos', entrada(l), h),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect((await corpo<ParcelamentoDetalheDto>(a)).id).toBe((await corpo<ParcelamentoDetalheDto>(b)).id);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM parcelamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(1);
    expect(await contarParcelas(l)).toBe(4);
  });

  test('RNF-21: mesma chave com corpo diferente responde 409 IDEMPOTENCIA_CONFLITO; chave malformada 400/422', async () => {
    const l = await montar();
    const h = { 'Idempotency-Key': 'chave-parcelas-0003' };
    await l.pedir('POST', '/parcelamentos', entrada(l), h);
    const r = await l.pedir('POST', '/parcelamentos', entrada(l, { valorParcela: 5000 }), h);
    expect(r.status).toBe(409);
    expect((await corpo<{ code: string }>(r)).code).toBe('IDEMPOTENCIA_CONFLITO');
    expect(await contarParcelas(l)).toBe(4);
    const ruim = await l.pedir('POST', '/parcelamentos', entrada(l), { 'Idempotency-Key': 'x' });
    expect(ruim.status).toBeGreaterThanOrEqual(400);
    expect(ruim.status).toBeLessThan(500);
  });
});
