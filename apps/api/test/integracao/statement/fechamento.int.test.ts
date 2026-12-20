import { describe, expect, test } from 'bun:test';
import type { ConferenciaDto, LancamentoDto, ParcelamentoDetalheDto } from '@extrato/shared';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { sha256Hex } from '../../../src/infra/sha256';
import type { DepsLedger } from '../../../src/modules/ledger/application/deps';
import { ExcluirLancamento } from '../../../src/modules/ledger/application/excluir-lancamento';
import { criarModuloLedger } from '../../../src/modules/ledger/composicao';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-postgres';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import type { DepsStatement } from '../../../src/modules/statement/application/deps';
import { FecharFatura } from '../../../src/modules/statement/application/fechar-fatura';
import { criarDepsStatement, criarGatewaysFatura } from '../../../src/modules/statement/composicao';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { guardaDeTeste } from '../../support/guarda';
import { montarLedger } from '../../support/ledger-http';

const AGORA = '2026-12-20T15:00:00Z';
type Problema = { code: string; detail: string; pendencias?: unknown };
type Item = ConferenciaDto['itens'][number];
const corpo = async <T>(res: Response) => (await res.json()) as T;
const MSG_FECHADA = 'Fatura fechada. Reabra para editar este lançamento.';

/** Usuário com o meio "C6 crédito" (fechamento 31) e o relógio em 20/12/2026. */
async function montar() {
  const l = await montarLedger({ comCredito: false });
  l.relogio.definir(AGORA);
  const u = await l.novoUsuario('Fábio Fechamento');
  const res = await u.pedir('POST', '/meios-pagamento', {
    nome: 'C6 crédito',
    tipo: 'CREDITO',
    diaFechamento: 31,
    diaVencimento: 7,
    emissor: 'C6',
  });
  expect(res.status).toBe(201);
  const credito = (await corpo<{ id: number }>(res)).id;

  async function lancar(
    estabelecimento: string,
    valor: number,
    data: string,
    extra: Record<string, unknown> = {},
  ): Promise<number> {
    const r = await u.pedir('POST', '/lancamentos', {
      valor,
      estabelecimento,
      data,
      meioPagamentoId: credito,
      responsavelId: u.titular,
      confirmarDuplicidade: true,
      ...extra,
    });
    expect(r.status).toBe(201);
    return (await corpo<{ id: number }>(r)).id;
  }
  async function importar(itens: string[], total: string, competencia = '2026-12'): Promise<ConferenciaDto> {
    const r = await u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(pdfDeFatura(itens, total), { meioPagamentoId: credito, competencia }),
    );
    expect(r.status).toBe(201);
    return corpo<ConferenciaDto>(r);
  }
  const patch = (faturaId: number, itemId: number, acao: Record<string, unknown>) =>
    u.pedir('PATCH', `/faturas/${faturaId}/itens/${itemId}`, acao);
  async function resolver(c: ConferenciaDto, descricao: string, acao: Record<string, unknown>) {
    const r = await patch(c.fatura.id, item(c, descricao).id, acao);
    expect(r.status).toBe(200);
    return corpo<ConferenciaDto>(r);
  }
  const fechar = (faturaId: number, nota?: string) =>
    u.pedir('POST', `/faturas/${faturaId}/fechar`, nota === undefined ? {} : { nota });
  const reabrir = (faturaId: number) => u.pedir('POST', `/faturas/${faturaId}/reabrir`);
  const fatura = async (id: number) => corpo<ConferenciaDto>(await u.pedir('GET', `/faturas/${id}`));
  const lancamento = async (id: number) => corpo<LancamentoDto>(await u.pedir('GET', `/lancamentos/${id}`));
  const corpoPut = (extra: Record<string, unknown> = {}) => ({
    valor: 4590,
    estabelecimento: 'Comper',
    data: '2026-12-15',
    meioPagamentoId: credito,
    responsavelId: u.titular,
    ...extra,
  });
  return {
    l,
    u,
    credito,
    lancar,
    importar,
    patch,
    resolver,
    fechar,
    reabrir,
    fatura,
    lancamento,
    corpoPut,
  };
}
type Montado = Awaited<ReturnType<typeof montar>>;

function item(c: ConferenciaDto, descricao: string): Item {
  const i = c.itens.find((x) => x.descricao === descricao);
  if (!i) throw new Error(`item ${descricao} não encontrado`);
  return i;
}

async function esperarProblema(res: Response, status: number, code: string): Promise<Problema> {
  expect(res.status).toBe(status);
  const p = await corpo<Problema>(res);
  expect(p.code).toBe(code);
  return p;
}

/** Comper e Drogaria lançados no dia e valor exatos → conferidos na importação; diferença 0. */
async function faturaConferida(m: Montado) {
  const comper = await m.lancar('Comper', 4590, '2026-12-15');
  const drogaria = await m.lancar('Drogaria', 1250, '2026-12-09');
  const c = await m.importar(['15/12 COMPER 45,90', '09/12 DROGARIA 12,50'], '58,40');
  expect(item(c, 'COMPER').status).toBe('CONFERIDO');
  expect(item(c, 'DROGARIA').status).toBe('CONFERIDO');
  expect(c.fatura.diferenca).toBe(0);
  return { comper, drogaria, c };
}

const ctx = (m: Montado) => ({ usuarioId: m.u.u.id, papel: 'USER' as const, requestId: 'teste-rollback' });
const cadastros = (cx: Conexao, u: number) => criarConsultaCadastros(criarRepositoriosRegistry(cx, u));

describe('fechar e reabrir a fatura (HU-22, UC-12, RN-FAT-16/17, RN-LAN-09)', () => {
  test('HU-22 #1: sem pendências e diferença 0 → FECHADA; trava só os vinculados; classificar continua livre', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const avulso = await m.lancar('Avulso Pix', 700, '2026-12-15', { meioPagamentoId: m.u.contaPropria });
    const c = await m.importar(['15/12 COMPER 45,90', '10/12 LOJA PARC 10,00'], '55,90');
    const parc = await corpo<ParcelamentoDetalheDto>(
      await m.u.pedir('POST', '/parcelamentos', {
        estabelecimento: 'Loja Parc',
        valorParcela: 1000,
        totalParcelas: 3,
        dataCompra: '2026-12-10',
        meioPagamentoId: m.credito,
        responsavelId: m.u.titular,
      }),
    );
    const [p1, p2] = parc.parcelas.map((p) => p.id) as [number, number, number];
    await m.resolver(c, 'LOJA PARC', { acao: 'VINCULAR', lancamentoId: p1 });

    const res = await m.fechar(c.fatura.id);
    expect(res.status).toBe(200);
    const f = await corpo<ConferenciaDto>(res);
    expect(f.fatura.status).toBe('FECHADA');
    // fechada_em pelo relógio da aplicação.
    expect(f.fatura.fechadaEm).toBe(new Date(AGORA).toISOString());

    const put = await esperarProblema(
      await m.u.pedir('PUT', `/lancamentos/${comper}`, m.corpoPut({ valor: 4600, confirmarConferido: true })),
      422,
      'FATURA_FECHADA',
    );
    expect(put.detail).toBe(MSG_FECHADA);
    await esperarProblema(
      await m.u.pedir('DELETE', `/lancamentos/${comper}?confirmarConferido=true`),
      422,
      'FATURA_FECHADA',
    );
    await esperarProblema(
      await m.u.pedir('PUT', `/lancamentos/${comper}/competencia`, { competencia: '2027-01' }),
      422,
      'FATURA_FECHADA',
    );
    const cat = await m.u.pedir('PUT', `/lancamentos/${comper}/categoria`, { categoriaId: m.u.mercado });
    expect(cat.status).toBe(200);
    expect((await corpo<LancamentoDto>(cat)).emFaturaFechada).toBe(true);
    // PUT só com categoria/estabelecimento também passa (não muda valor, data, meio nem competência).
    const soTexto = await m.u.pedir(
      'PUT',
      `/lancamentos/${comper}`,
      m.corpoPut({ estabelecimento: 'Comper Centro', categoriaId: m.u.restaurantes }),
    );
    expect(soTexto.status).toBe(200);

    const lista = await corpo<{ itens: LancamentoDto[] }>(
      await m.u.pedir('GET', '/lancamentos?competencia=2026-12&tamanho=100'),
    );
    const marca = new Map(lista.itens.map((x) => [x.id, x.emFaturaFechada]));
    expect(marca.get(comper)).toBe(true);
    expect(marca.get(p1)).toBe(true);
    expect(marca.get(avulso)).toBe(false);
    expect((await m.lancamento(comper)).emFaturaFechada).toBe(true);
    expect((await m.lancamento(avulso)).emFaturaFechada).toBe(false);
    const det = await corpo<ParcelamentoDetalheDto>(await m.u.pedir('GET', `/parcelamentos/${parc.id}`));
    expect(det.parcelas.map((p) => p.emFaturaFechada)).toEqual([true, false, false]);
    expect(p2).toBeGreaterThan(0);
    expect((await m.fatura(c.fatura.id)).itens.every((i) => i.status === 'CONFERIDO')).toBe(true);
  });

  test('HU-22 #2: diferença 2551 sem nota → 400 NOTA_FECHAMENTO_OBRIGATORIA; com nota fecha e grava', async () => {
    const m = await montar();
    await m.lancar('Comper', 4590, '2026-12-15');
    const c = await m.importar(['15/12 COMPER 45,90', '11/12 FOOD TO SAVE 25,51'], '71,41');
    const d = await m.resolver(c, 'FOOD TO SAVE', { acao: 'IGNORAR', nota: 'Cobrança contestada' });
    expect(d.fatura.diferenca).toBe(2551);
    await esperarProblema(await m.fechar(c.fatura.id), 400, 'NOTA_FECHAMENTO_OBRIGATORIA');
    await esperarProblema(await m.fechar(c.fatura.id, '   '), 400, 'NOTA_FECHAMENTO_OBRIGATORIA');
    expect((await m.fatura(c.fatura.id)).fatura.status).toBe('EM_CONFERENCIA');
    const r = await m.fechar(c.fatura.id, 'Compra da próxima fatura');
    expect(r.status).toBe(200);
    const f = await corpo<ConferenciaDto>(r);
    expect(f.fatura.status).toBe('FECHADA');
    expect(f.fatura.notaFechamento).toBe('Compra da próxima fatura');
  });

  test('HU-22 #3: com 1 PROVAVEL e 1 SO_NA_FATURA → 409 FATURA_COM_PENDENCIAS listando o que falta', async () => {
    const m = await montar();
    await m.lancar('Comper', 4590, '2026-12-09');
    const c = await m.importar(['15/12 COMPER 45,90', '11/12 FOOD TO SAVE 20,51'], '66,41');
    expect(item(c, 'COMPER').status).toBe('PROVAVEL');
    const p = await esperarProblema(await m.fechar(c.fatura.id, 'qualquer'), 409, 'FATURA_COM_PENDENCIAS');
    expect(p.pendencias).toEqual([
      { status: 'PROVAVEL', quantidade: 1 },
      { status: 'SO_NA_FATURA', quantidade: 1 },
    ]);
    expect((await m.fatura(c.fatura.id)).fatura.status).toBe('EM_CONFERENCIA');
  });

  test('HU-22 #4: reabrir → EM_CONFERENCIA, nota preservada, lançamento editável; 409 nos estados errados', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    await esperarProblema(await m.reabrir(c.fatura.id), 409, 'FATURA_NAO_FECHADA');
    expect((await m.fechar(c.fatura.id, 'Nota guardada')).status).toBe(200);
    await esperarProblema(await m.fechar(c.fatura.id, 'de novo'), 409, 'FATURA_JA_FECHADA');
    await esperarProblema(
      await m.patch(c.fatura.id, item(c, 'COMPER').id, { acao: 'DESFAZER' }),
      409,
      'FATURA_JA_FECHADA',
    );
    expect((await m.lancamento(comper)).emFaturaFechada).toBe(true);

    const r = await m.reabrir(c.fatura.id);
    expect(r.status).toBe(200);
    const f = await corpo<ConferenciaDto>(r);
    expect(f.fatura.status).toBe('EM_CONFERENCIA');
    expect(f.fatura.fechadaEm).toBeNull();
    expect(f.fatura.notaFechamento).toBe('Nota guardada');
    await esperarProblema(await m.reabrir(c.fatura.id), 409, 'FATURA_NAO_FECHADA');

    expect((await m.lancamento(comper)).emFaturaFechada).toBe(false);
    const put = await m.u.pedir(
      'PUT',
      `/lancamentos/${comper}`,
      m.corpoPut({ valor: 4600, confirmarConferido: true }),
    );
    expect(put.status).toBe(200);
  });

  test('Review Focus 4: fechar × resolver concorrentes terminam num estado coerente', async () => {
    const m = await montar();
    const { c } = await faturaConferida(m);
    const [rf, rp] = await Promise.all([
      m.fechar(c.fatura.id),
      m.patch(c.fatura.id, item(c, 'COMPER').id, { acao: 'DESFAZER' }),
    ]);
    const f = await m.fatura(c.fatura.id);
    if (rf.status === 200) {
      await esperarProblema(rp, 409, 'FATURA_JA_FECHADA');
      expect(f.fatura.status).toBe('FECHADA');
      expect(item(f, 'COMPER').status).toBe('CONFERIDO');
    } else {
      // O DESFAZER venceu: a fatura ganhou uma pendência e o fechamento foi recusado.
      expect(rp.status).toBe(200);
      await esperarProblema(rf, 409, 'FATURA_COM_PENDENCIAS');
      expect(f.fatura.status).toBe('EM_CONFERENCIA');
      expect(item(f, 'COMPER').status).toBe('SO_NA_FATURA');
    }
  });

  test('Review Focus 4: fechar × editar lançamento vinculado nunca deixa fatura fechada com pendência nem item conferido alterado', async () => {
    for (let rodada = 0; rodada < 4; rodada++) {
      const m = await montar();
      const { comper, c } = await faturaConferida(m);
      const [rf, re] = await Promise.all([
        m.fechar(c.fatura.id),
        m.u.pedir('PUT', `/lancamentos/${comper}`, m.corpoPut({ valor: 4600, confirmarConferido: true })),
      ]);
      const f = await m.fatura(c.fatura.id);
      const l = await m.lancamento(comper);
      const it = item(f, 'COMPER');
      // Invariantes nas duas ordens.
      expect(f.fatura.status === 'FECHADA' && f.fatura.pendencias > 0).toBe(false);
      if (it.status === 'CONFERIDO') expect(l.valor).toBe(4590);
      if (rf.status === 200) {
        await esperarProblema(re, 422, 'FATURA_FECHADA');
        expect(f.fatura.status).toBe('FECHADA');
        expect(it.lancamento?.id).toBe(comper);
      } else {
        expect(re.status).toBe(200);
        await esperarProblema(rf, 409, 'FATURA_COM_PENDENCIAS');
        expect(it).toMatchObject({ status: 'SO_NA_FATURA', lancamento: null });
        expect(l.valor).toBe(4600);
      }
    }
  });

  test('RNF-20: falha depois de gravar o status desfaz o fechamento', async () => {
    const m = await montar();
    const { c } = await faturaConferida(m);
    const ledger = criarModuloLedger({ pool: m.l.pool, relogio: m.l.relogio, consultaCadastros: cadastros });
    const reais = criarDepsStatement({
      relogio: m.l.relogio,
      consultaCadastros: cadastros,
      lancamentoGateway: ledger.lancamentoGateway,
    });
    const deps: DepsStatement<Conexao> = {
      ...reais,
      faturas: (cx, u) => {
        const repo = reais.faturas(cx, u);
        return Object.assign(Object.create(Object.getPrototypeOf(repo)), repo, {
          definirStatus: async (id: number, s: Parameters<typeof repo.definirStatus>[1]) => {
            await repo.definirStatus(id, s);
            throw new Error('falha simulada depois de definir o status');
          },
        });
      },
    };
    const caso = new FecharFatura(new UnitOfWorkPostgres(m.l.pool), deps);
    await expect(caso.rodar({ faturaId: c.fatura.id, nota: null }, ctx(m))).rejects.toThrow('falha simulada');
    const f = await m.fatura(c.fatura.id);
    expect(f.fatura.status).toBe('EM_CONFERENCIA');
    expect(f.fatura.fechadaEm).toBeNull();
  });
});

describe('alterar lançamento vinculado desfaz o vínculo do item (RN-LAN-08, Review Focus 5)', () => {
  test('PUT com novo valor e confirmação → item SO_NA_FATURA sem lançamento, conferência recalculada', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    await esperarProblema(
      await m.u.pedir('PUT', `/lancamentos/${comper}`, m.corpoPut({ valor: 4600 })),
      409,
      'CONFIRMACAO_CONFERIDO_NECESSARIA',
    );
    const r = await m.u.pedir(
      'PUT',
      `/lancamentos/${comper}`,
      m.corpoPut({ valor: 4600, confirmarConferido: true }),
    );
    expect(r.status).toBe(200);
    expect((await corpo<LancamentoDto>(r)).conferido).toBe(false);
    const f = await m.fatura(c.fatura.id);
    expect(item(f, 'COMPER')).toMatchObject({
      status: 'SO_NA_FATURA',
      lancamento: null,
      decisaoUsuario: false,
    });
    expect(f.fatura.totalLancado).toBe(4600 + 1250);
    expect(f.fatura.diferenca).toBe(5840 - 5850);
    expect(f.naoApareceram.map((x) => x.id)).toEqual([comper]);
  });

  test('DELETE com confirmação → item SO_NA_FATURA (não CONFERIDO órfão)', async () => {
    const m = await montar();
    const { drogaria, c } = await faturaConferida(m);
    const r = await m.u.pedir('DELETE', `/lancamentos/${drogaria}?confirmarConferido=true`);
    expect(r.status).toBe(204);
    const f = await m.fatura(c.fatura.id);
    expect(item(f, 'DROGARIA')).toMatchObject({ status: 'SO_NA_FATURA', lancamento: null });
    expect(f.fatura.pendencias).toBe(1);
  });

  test('RN-LAN-08: PUT trocando o tipo (DESPESA → ESTORNO) em fatura aberta → item SO_NA_FATURA e lançamento sem conferido', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    await esperarProblema(
      await m.u.pedir('PUT', `/lancamentos/${comper}`, m.corpoPut({ tipo: 'ESTORNO' })),
      409,
      'CONFIRMACAO_CONFERIDO_NECESSARIA',
    );
    const r = await m.u.pedir(
      'PUT',
      `/lancamentos/${comper}`,
      m.corpoPut({ tipo: 'ESTORNO', confirmarConferido: true }),
    );
    expect(r.status).toBe(200);
    expect(await corpo<LancamentoDto>(r)).toMatchObject({ tipo: 'ESTORNO', conferido: false });
    const f = await m.fatura(c.fatura.id);
    expect(item(f, 'COMPER')).toMatchObject({
      status: 'SO_NA_FATURA',
      lancamento: null,
      decisaoUsuario: false,
    });
  });

  test('RN-LAN-09: PUT trocando o tipo em fatura fechada → 422 FATURA_FECHADA e nada muda', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    expect((await m.fechar(c.fatura.id)).status).toBe(200);
    await esperarProblema(
      await m.u.pedir(
        'PUT',
        `/lancamentos/${comper}`,
        m.corpoPut({ tipo: 'ESTORNO', confirmarConferido: true }),
      ),
      422,
      'FATURA_FECHADA',
    );
    expect(await m.lancamento(comper)).toMatchObject({ tipo: 'DESPESA', conferido: true });
    expect(item(await m.fatura(c.fatura.id), 'COMPER').status).toBe('CONFERIDO');
  });

  test('mudar só categoria e estabelecimento não desvincula', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    const r = await m.u.pedir(
      'PUT',
      `/lancamentos/${comper}`,
      m.corpoPut({ estabelecimento: 'Comper Centro', categoriaId: m.u.mercado }),
    );
    expect(r.status).toBe(200);
    const f = await m.fatura(c.fatura.id);
    expect(item(f, 'COMPER').status).toBe('CONFERIDO');
    expect(item(f, 'COMPER').lancamento?.id).toBe(comper);
    expect((await m.lancamento(comper)).conferido).toBe(true);
  });

  test('RF-LAN-11: lote de categoria e responsável em lançamento conferido mantém o item vinculado', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    const r = await m.u.pedir('PUT', '/lancamentos/lote', { ids: [comper], categoriaId: m.u.mercado });
    expect(r.status).toBe(200);
    const f = await m.fatura(c.fatura.id);
    expect(item(f, 'COMPER').status).toBe('CONFERIDO');
    expect(item(f, 'COMPER').lancamento?.id).toBe(comper);
    expect((await m.lancamento(comper)).conferido).toBe(true);
  });

  test('parcelamento: mudar o valor ou cancelar com parcela futura vinculada (fatura aberta) → item SO_NA_FATURA', async () => {
    const m = await montar();
    const parc = await corpo<ParcelamentoDetalheDto>(
      await m.u.pedir('POST', '/parcelamentos', {
        estabelecimento: 'Loja Parc',
        valorParcela: 1000,
        totalParcelas: 3,
        dataCompra: '2026-12-10',
        meioPagamentoId: m.credito,
        responsavelId: m.u.titular,
      }),
    );
    const p2 = (parc.parcelas[1] as LancamentoDto).id;
    const jan = await m.importar(['10/01 LOJA PARC 10,50'], '10,50', '2027-01');
    const vinc = await m.resolver(jan, 'LOJA PARC', { acao: 'VINCULAR', lancamentoId: p2 });
    expect(item(vinc, 'LOJA PARC')).toMatchObject({ status: 'DIVERGENTE', lancamento: { id: p2 } });

    const put = await m.u.pedir('PUT', `/parcelamentos/${parc.id}`, {
      valorParcela: 1100,
      responsavelId: m.u.titular,
      categoriaId: null,
    });
    expect(put.status).toBe(200);
    expect(item(await m.fatura(jan.fatura.id), 'LOJA PARC')).toMatchObject({
      status: 'SO_NA_FATURA',
      lancamento: null,
    });

    await m.resolver(jan, 'LOJA PARC', { acao: 'VINCULAR', lancamentoId: p2 });
    const cancelar = await m.u.pedir('POST', `/parcelamentos/${parc.id}/cancelar`);
    expect(cancelar.status).toBe(200);
    expect(item(await m.fatura(jan.fatura.id), 'LOJA PARC')).toMatchObject({
      status: 'SO_NA_FATURA',
      lancamento: null,
    });
  });

  test('RN-PAR-04/RN-LAN-08: parcela conferida (item CONFERIDO) não muda no PUT do parcelamento e segue conferida', async () => {
    const m = await montar();
    const parc = await corpo<ParcelamentoDetalheDto>(
      await m.u.pedir('POST', '/parcelamentos', {
        estabelecimento: 'Loja Parc',
        valorParcela: 1000,
        totalParcelas: 3,
        dataCompra: '2026-12-10',
        meioPagamentoId: m.credito,
        responsavelId: m.u.titular,
      }),
    );
    const p2 = (parc.parcelas[1] as LancamentoDto).id;
    // A importação já casa a parcela 2 (mesmo valor, cartão e competência) e a marca conferida.
    const jan = await m.importar(['10/01 LOJA PARC 10,00'], '10,00', '2027-01');
    expect(item(jan, 'LOJA PARC')).toMatchObject({
      status: 'CONFERIDO',
      lancamento: { id: p2, conferido: true },
    });
    const put = await m.u.pedir('PUT', `/parcelamentos/${parc.id}`, {
      valorParcela: 1100,
      responsavelId: m.u.titular,
      categoriaId: null,
    });
    expect(put.status).toBe(200);
    const parcelas = (await corpo<ParcelamentoDetalheDto>(put)).parcelas;
    expect(parcelas.map((p) => [p.valor, p.conferido])).toEqual([
      [1000, false],
      [1000, true],
      [1100, false],
    ]);
    expect(item(await m.fatura(jan.fatura.id), 'LOJA PARC')).toMatchObject({
      status: 'CONFERIDO',
      lancamento: { id: p2, conferido: true },
    });
  });

  test('RNF-20: falha no delete depois de desvincular → item continua vinculado', async () => {
    const m = await montar();
    const { drogaria, c } = await faturaConferida(m);
    const gateways = criarGatewaysFatura();
    const deps: DepsLedger<Conexao> = {
      guarda: guardaDeTeste,
      repos: (cx, u) => {
        const r = criarRepositoriosLedger(cx, u);
        return {
          ...r,
          lancamentos: Object.assign(Object.create(Object.getPrototypeOf(r.lancamentos)), r.lancamentos, {
            excluir: async () => {
              throw new Error('falha simulada no delete');
            },
          }),
        };
      },
      cadastros,
      faturaFechada: gateways.faturaFechada,
      vinculoFatura: gateways.vinculoFatura,
      relogio: m.l.relogio,
      sha256: sha256Hex,
    };
    const caso = new ExcluirLancamento(new UnitOfWorkPostgres(m.l.pool), deps);
    await expect(caso.rodar({ id: drogaria, confirmarConferido: true }, ctx(m))).rejects.toThrow(
      'falha simulada',
    );
    const f = await m.fatura(c.fatura.id);
    expect(item(f, 'DROGARIA')).toMatchObject({ status: 'CONFERIDO', lancamento: { id: drogaria } });
  });
});

describe('mover para a próxima fatura (HU-21 #2)', () => {
  test('HU-21 #2: lançamento que não apareceu → PUT …/competencia 2027-01 → manual e fora de naoApareceram', async () => {
    const m = await montar();
    const loja = await m.lancar('Loja de dezembro', 3333, '2026-12-18');
    const c = await m.importar(['15/12 COMPER 45,90'], '45,90');
    expect(c.naoApareceram.map((x) => x.id)).toEqual([loja]);
    const r = await m.u.pedir('PUT', `/lancamentos/${loja}/competencia`, { competencia: '2027-01' });
    expect(r.status).toBe(200);
    expect(await corpo<LancamentoDto>(r)).toMatchObject({
      id: loja,
      competencia: '2027-01',
      competenciaManual: true,
      emFaturaFechada: false,
    });
    expect((await m.fatura(c.fatura.id)).naoApareceram).toEqual([]);
    // Voltar para a competência calculada deixa de ser manual (CompetenciaCalculator.forcada).
    const volta = await m.u.pedir('PUT', `/lancamentos/${loja}/competencia`, { competencia: '2026-12' });
    expect(await corpo<LancamentoDto>(volta)).toMatchObject({
      competencia: '2026-12',
      competenciaManual: false,
    });
  });

  test('mover lançamento vinculado de fatura aberta desvincula o item; inexistente → 404; corpo inválido → 400', async () => {
    const m = await montar();
    const { comper, c } = await faturaConferida(m);
    // Conferido exige confirmação (RN-LAN-08), como no PUT /lancamentos/:id.
    const sem = await esperarProblema(
      await m.u.pedir('PUT', `/lancamentos/${comper}/competencia`, { competencia: '2027-01' }),
      409,
      'CONFIRMACAO_CONFERIDO_NECESSARIA',
    );
    expect(sem.detail).toBe(
      'Este lançamento já foi conferido. Alterar valor, data, meio ou competência, ou excluir, desfaz o vínculo com a fatura. Confirme para continuar.',
    );
    expect(item(await m.fatura(c.fatura.id), 'COMPER').status).toBe('CONFERIDO');
    const r = await m.u.pedir('PUT', `/lancamentos/${comper}/competencia`, {
      competencia: '2027-01',
      confirmarConferido: true,
    });
    expect(r.status).toBe(200);
    expect((await corpo<LancamentoDto>(r)).conferido).toBe(false);
    expect(item(await m.fatura(c.fatura.id), 'COMPER')).toMatchObject({
      status: 'SO_NA_FATURA',
      lancamento: null,
    });
    await esperarProblema(
      await m.u.pedir('PUT', '/lancamentos/999999999/competencia', { competencia: '2027-01' }),
      404,
      'RECURSO_NAO_ENCONTRADO',
    );
    await esperarProblema(
      await m.u.pedir('PUT', `/lancamentos/${comper}/competencia`, { competencia: '2027-13' }),
      400,
      'ENTRADA_INVALIDA',
    );
  });
});
