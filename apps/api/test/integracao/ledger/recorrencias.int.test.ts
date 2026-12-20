import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, PreviaGeracaoDto, RecorrenciaDto, ResultadoGeracaoDto } from '@extrato/shared';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { sha256Hex } from '../../../src/infra/sha256';
import type { DepsLedger } from '../../../src/modules/ledger/application/deps';
import {
  FaturaFechadaSempreAberta,
  SemVinculoFatura,
} from '../../../src/modules/ledger/application/fatura-gateways';
import { GerarFixos } from '../../../src/modules/ledger/application/gerar-fixos';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-postgres';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import { guardaDeTeste } from '../../support/guarda';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

async function criarFixo(l: Ledger, extra: Record<string, unknown> = {}) {
  const res = await l.pedir('POST', '/recorrencias', {
    descricao: 'Internet',
    valorPadrao: 9990,
    diaMes: 10,
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    inicioCompetencia: '2026-12',
    ...extra,
  });
  return res;
}

const gerar = (l: Ledger, competencia: string) => l.pedir('POST', '/recorrencias/geracao', { competencia });
const doMes = async (l: Ledger, competencia: string) =>
  (await corpo<{ itens: LancamentoDto[] }>(await l.pedir('GET', `/lancamentos?competencia=${competencia}`)))
    .itens;

describe('HTTP de fixos (HU-13, HU-14)', () => {
  test('HU-13 #1: cria fixo ativo e lista', async () => {
    const l = await montarLedger();
    const res = await criarFixo(l);
    expect(res.status).toBe(201);
    const r = await corpo<RecorrenciaDto>(res);
    expect(r.situacao).toBe('ATIVA');
    expect(r.estabelecimento).toBe('Internet');
    expect(r.valorPadrao).toBe(9990);
    const { itens } = await corpo<{ itens: RecorrenciaDto[] }>(await l.pedir('GET', '/recorrencias'));
    expect(itens.map((i) => i.id)).toEqual([r.id]);
  });

  test('RN-CAD-05: meio inativo não aceita novo fixo (422) e PUT atualiza', async () => {
    const l = await montarLedger();
    await l.pedir('POST', `/meios-pagamento/${l.credito}/inativar`);
    expect((await criarFixo(l, { meioPagamentoId: l.credito })).status).toBe(422);
    const r = await corpo<RecorrenciaDto>(await criarFixo(l));
    const put = await l.pedir('PUT', `/recorrencias/${r.id}`, {
      descricao: 'Internet Fibra',
      valorPadrao: 11990,
      diaMes: 5,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-12',
    });
    expect(put.status).toBe(200);
    expect((await corpo<RecorrenciaDto>(put)).valorPadrao).toBe(11990);
  });

  test('HU-13 #2: pausar bloqueia a geração, mantém o gerado e retomar volta a gerar', async () => {
    const l = await montarLedger();
    const r = await corpo<RecorrenciaDto>(await criarFixo(l));
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2026-12'))).criados).toBe(1);
    expect((await l.pedir('POST', `/recorrencias/${r.id}/pausar`)).status).toBe(204);
    const lista = await corpo<{ itens: RecorrenciaDto[] }>(await l.pedir('GET', '/recorrencias'));
    expect(lista.itens[0]?.situacao).toBe('PAUSADA');
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2027-01'))).criados).toBe(0);
    expect(await doMes(l, '2026-12')).toHaveLength(1);
    expect((await l.pedir('POST', `/recorrencias/${r.id}/retomar`)).status).toBe(204);
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2027-01'))).criados).toBe(1);
  });

  test('HU-13 #3: encerrar em 2027-01 gera em 2027-01 e não em 2027-02; fim antes do início é 400', async () => {
    const l = await montarLedger();
    const r = await corpo<RecorrenciaDto>(await criarFixo(l));
    const ruim = await l.pedir('POST', `/recorrencias/${r.id}/encerrar`, { fimCompetencia: '2026-11' });
    expect(ruim.status).toBe(400);
    expect((await corpo<{ code: string }>(ruim)).code).toBe('ENCERRAMENTO_INVALIDO');
    expect(
      (await l.pedir('POST', `/recorrencias/${r.id}/encerrar`, { fimCompetencia: '2027-01' })).status,
    ).toBe(204);
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2027-01'))).criados).toBe(1);
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2027-02'))).criados).toBe(0);
    const lista = await corpo<{ itens: RecorrenciaDto[] }>(await l.pedir('GET', '/recorrencias'));
    expect(lista.itens[0]?.situacao).toBe('ENCERRADA');
  });

  test('HU-14 #2/#3: prévia, geração idempotente e lançamentos com recorrenciaId', async () => {
    const l = await montarLedger();
    for (const d of ['Internet', 'Aluguel', 'Academia']) await criarFixo(l, { descricao: d });
    const previa = await corpo<PreviaGeracaoDto>(
      await l.pedir('GET', '/recorrencias/geracao?competencia=2026-12'),
    );
    expect(previa.itens).toHaveLength(3);
    expect(previa.itens.every((i) => !i.jaGerado && i.data === '2026-12-10' && i.valor === 9990)).toBe(true);

    expect(await corpo<ResultadoGeracaoDto>(await gerar(l, '2026-12'))).toEqual({
      competencia: '2026-12',
      criados: 3,
      jaExistentes: 0,
    });
    expect(await corpo<ResultadoGeracaoDto>(await gerar(l, '2026-12'))).toEqual({
      competencia: '2026-12',
      criados: 0,
      jaExistentes: 3,
    });
    const depois = await corpo<PreviaGeracaoDto>(
      await l.pedir('GET', '/recorrencias/geracao?competencia=2026-12'),
    );
    expect(depois.itens.every((i) => i.jaGerado)).toBe(true);
    const itens = await doMes(l, '2026-12');
    expect(itens).toHaveLength(3);
    expect(itens.every((i) => i.recorrenciaId !== null)).toBe(true);
  });

  test('HU-14 #4 / HU-13 #4 / RN-REC-03: variável usa o último valor e fica a confirmar', async () => {
    const l = await montarLedger();
    await criarFixo(l, {
      descricao: 'Luz',
      valorPadrao: 8000,
      valorVariavel: true,
      inicioCompetencia: '2026-11',
    });
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2026-11'))).criados).toBe(1);
    const [nov] = await doMes(l, '2026-11');
    const n = nov as LancamentoDto;
    expect(n.valor).toBe(8000);
    expect(n.aConfirmar).toBe(true);
    const put = await l.pedir('PUT', `/lancamentos/${n.id}`, {
      valor: 8530,
      estabelecimento: n.estabelecimento,
      data: n.data,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
    });
    expect(put.status).toBe(200);
    expect((await corpo<LancamentoDto>(put)).aConfirmar).toBe(false);
    await gerar(l, '2026-12');
    const [dez] = await doMes(l, '2026-12');
    expect((dez as LancamentoDto).valor).toBe(8530);
    expect((dez as LancamentoDto).aConfirmar).toBe(true);
  });

  test('revisão final #6 / RN-REC-03: salvar o variável sem mudar o valor confirma', async () => {
    const l = await montarLedger();
    await criarFixo(l, { descricao: 'Água', valorPadrao: 6000, valorVariavel: true });
    await gerar(l, '2026-12');
    const [n] = (await doMes(l, '2026-12')) as LancamentoDto[];
    expect(n?.aConfirmar).toBe(true);
    const put = await l.pedir('PUT', `/lancamentos/${n?.id}`, {
      valor: 6000,
      estabelecimento: n?.estabelecimento,
      data: n?.data,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
    });
    expect(put.status).toBe(200);
    expect((await corpo<LancamentoDto>(put)).aConfirmar).toBe(false);
  });

  test('revisão final #2: mover fixo gerado para mês em que já foi gerado é 409; mês livre libera a origem', async () => {
    const l = await montarLedger();
    await criarFixo(l, { inicioCompetencia: '2026-11' });
    await gerar(l, '2026-11');
    await gerar(l, '2026-12');
    const [nov] = (await doMes(l, '2026-11')) as LancamentoDto[];
    const mover = (competencia: string) =>
      l.pedir('PUT', `/lancamentos/${nov?.id}`, {
        valor: nov?.valor,
        estabelecimento: nov?.estabelecimento,
        data: nov?.data,
        meioPagamentoId: l.contaPropria,
        responsavelId: l.titular,
        competencia,
      });
    const res = await mover('2026-12');
    expect(res.status).toBe(409);
    const p = await corpo<{ code: string; detail: string }>(res);
    expect(p.code).toBe('FIXO_JA_GERADO_NA_COMPETENCIA');
    expect(p.detail).toBe('Este fixo já foi gerado nesse mês.');
    expect(await doMes(l, '2026-11')).toHaveLength(1);
    // Semântica decidida: mover para um mês ainda não gerado libera o mês de origem.
    expect((await mover('2027-01')).status).toBe(200);
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2026-11'))).criados).toBe(1);
  });

  test('revisão final #16: PUT de fixo com meio inativo inalterado passa', async () => {
    const l = await montarLedger();
    const r = await corpo<RecorrenciaDto>(await criarFixo(l, { meioPagamentoId: l.credito }));
    await l.pedir('POST', `/meios-pagamento/${l.credito}/inativar`);
    const put = await l.pedir('PUT', `/recorrencias/${r.id}`, {
      descricao: 'Internet Fibra',
      valorPadrao: 11990,
      diaMes: 10,
      meioPagamentoId: l.credito,
      responsavelId: l.titular,
      inicioCompetencia: '2026-12',
    });
    expect(put.status).toBe(200);
    expect((await corpo<RecorrenciaDto>(put)).estabelecimento).toBe('Internet Fibra');
  });

  test('HU-14 #5 / RN-REC-02: dia 31 em novembro vira 30', async () => {
    const l = await montarLedger();
    await criarFixo(l, { diaMes: 31, inicioCompetencia: '2026-11' });
    await gerar(l, '2026-11');
    expect((await doMes(l, '2026-11'))[0]?.data).toBe('2026-11-30');
  });

  test('cadastro inativo não bloqueia a geração: fixo cujo meio foi inativado ainda é gerado', async () => {
    const l = await montarLedger();
    await criarFixo(l, { meioPagamentoId: l.credito });
    await l.pedir('POST', `/meios-pagamento/${l.credito}/inativar`);
    expect((await corpo<ResultadoGeracaoDto>(await gerar(l, '2026-12'))).criados).toBe(1);
  });

  test('Review Focus 2: dois POST simultâneos de geração criam cada lançamento uma vez', async () => {
    const l = await montarLedger();
    for (const d of ['Internet', 'Aluguel', 'Academia']) await criarFixo(l, { descricao: d });
    const [r1, r2] = await Promise.all([gerar(l, '2026-12'), gerar(l, '2026-12')]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const a = await corpo<ResultadoGeracaoDto>(r1);
    const b = await corpo<ResultadoGeracaoDto>(r2);
    expect(a.criados + b.criados).toBe(3);
    // Revisão final #16: cada fixo é criado por um e visto como já existente pelo outro.
    expect(a.jaExistentes + b.jaExistentes).toBe(3);
    expect(await doMes(l, '2026-12')).toHaveLength(3);
  });

  test('COMPETENCIA_MUITO_FUTURA: 13 meses à frente é 422, 12 passa', async () => {
    const l = await montarLedger();
    const res = await gerar(l, '2028-01');
    expect(res.status).toBe(422);
    expect((await corpo<{ code: string }>(res)).code).toBe('COMPETENCIA_MUITO_FUTURA');
    expect((await gerar(l, '2027-12')).status).toBe(200);
  });

  test('RNF-20: falha no meio da geração desfaz tudo', async () => {
    const l = await montarLedger();
    for (const d of ['Internet', 'Aluguel', 'Academia']) await criarFixo(l, { descricao: d });
    const uow = new UnitOfWorkPostgres(l.pool);
    const deps: DepsLedger<Parameters<typeof criarRepositoriosLedger>[0]> = {
      guarda: guardaDeTeste,
      repos: (cx, usuarioId) => {
        const repos = criarRepositoriosLedger(cx, usuarioId);
        let chamadas = 0;
        const original = repos.lancamentos.inserirSeAusente.bind(repos.lancamentos);
        repos.lancamentos.inserirSeAusente = async (d) => {
          if (++chamadas === 2) throw new Error('falha simulada');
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
      new GerarFixos(uow, deps).rodar(
        { competencia: '2026-12' },
        { usuarioId: l.u.id, papel: 'USER', requestId: 'teste' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await doMes(l, '2026-12')).toHaveLength(0);
  });

  test('DELETE: com lançamento gerado é 409; sem lançamento é 204', async () => {
    const l = await montarLedger();
    const com = await corpo<RecorrenciaDto>(await criarFixo(l));
    const sem = await corpo<RecorrenciaDto>(
      await criarFixo(l, { descricao: 'Futuro', inicioCompetencia: '2027-06' }),
    );
    await gerar(l, '2026-12');
    const res = await l.pedir('DELETE', `/recorrencias/${com.id}`);
    expect(res.status).toBe(409);
    expect((await corpo<{ code: string }>(res)).code).toBe('RECORRENCIA_COM_LANCAMENTOS');
    expect((await l.pedir('DELETE', `/recorrencias/${sem.id}`)).status).toBe(204);
  });

  test('RN-ISO-02: referência de outro usuário responde 404 igual ao inexistente', async () => {
    const l = await montarLedger();
    const b = await l.novoUsuario('Bruno Fixos');
    const alheio = await criarFixo(l, { meioPagamentoId: b.contaPropria });
    const nada = await criarFixo(l, { meioPagamentoId: 999_999_999 });
    expect(alheio.status).toBe(404);
    const { request_id: _a, ...ca } = await corpo<Record<string, unknown>>(alheio);
    const { request_id: _b, ...cn } = await corpo<Record<string, unknown>>(nada);
    expect(ca.code).toBe('RECURSO_NAO_ENCONTRADO');
    expect(ca).toEqual(cn);
  });
});
