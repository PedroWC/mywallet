import { describe, expect, test } from 'bun:test';
import type { CorpoLancamento } from '../../features/lancamentos/api';
import { ErroApi } from '../api';
import { criarArmazemMemoria } from './armazem-memoria';
import { AVISO_DIAS, criarFila, esperaMs, LIMITE_ITENS } from './fila';
import type { ArmazemFila } from './tipos';

const corpo = (estabelecimento = 'Padaria'): CorpoLancamento => ({
  tipo: 'DESPESA',
  valor: 1250,
  estabelecimento,
  data: '2026-12-17',
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  observacao: null,
  pagoComReserva: false,
  confirmarDuplicidade: false,
});

type Enviar = (c: CorpoLancamento, chave: string) => Promise<void>;

function montar(opcoes: { enviar?: Enviar; armazem?: ArmazemFila; usuarioId?: string } = {}) {
  let relogio = new Date('2026-12-17T12:00:00Z');
  let n = 0;
  const armazem = opcoes.armazem ?? criarArmazemMemoria();
  const chamadas: { estabelecimento: string; chave: string; confirmar: boolean }[] = [];
  let emVoo = 0;
  let maxEmVoo = 0;
  const enviar: Enviar =
    opcoes.enviar ??
    (async (c, chave) => {
      emVoo++;
      maxEmVoo = Math.max(maxEmVoo, emVoo);
      await Promise.resolve();
      chamadas.push({ estabelecimento: c.estabelecimento, chave, confirmar: c.confirmarDuplicidade });
      emVoo--;
    });
  const fila = criarFila({
    armazem,
    usuarioId: opcoes.usuarioId ?? '1',
    enviar,
    agora: () => relogio,
    novoId: () => `id-${++n}`,
    novaChave: () => `chave-${n}`,
  });
  return {
    fila,
    armazem,
    chamadas,
    maxEmVoo: () => maxEmVoo,
    avancar: (ms: number) => {
      relogio = new Date(relogio.getTime() + ms);
    },
  };
}

const erro = (status: number, code: string, detail = 'x') => new ErroApi(status, code, detail);

describe('fila offline (RF-LAN-13)', () => {
  test('esperaMs cresce e tem teto de 60 s', () => {
    expect(esperaMs(0)).toBe(2000);
    expect(esperaMs(1)).toBe(4000);
    expect(esperaMs(10)).toBe(60_000);
  });

  test('CA-02: envia em ordem de criadoEm, um por vez', async () => {
    const t = montar();
    await t.fila.enfileirar(corpo('A'));
    t.avancar(1000);
    await t.fila.enfileirar(corpo('B'));
    t.avancar(1000);
    await t.fila.enfileirar(corpo('C'));
    const r = await t.fila.enviarPendentes();
    expect(r.enviados).toBe(3);
    expect(t.chamadas.map((c) => c.estabelecimento)).toEqual(['A', 'B', 'C']);
    expect(t.maxEmVoo()).toBe(1);
    expect(await t.fila.listar()).toEqual([]);
  });

  test('CA-03: reenvio usa a mesma chave gravada no item', async () => {
    let falhar = true;
    const chaves: string[] = [];
    const t = montar({
      enviar: async (_c, chave) => {
        chaves.push(chave);
        if (falhar) throw erro(0, 'ERRO_DE_REDE');
      },
    });
    const r = await t.fila.enfileirar(corpo(), 'chave-do-post');
    expect(r.ok && r.item.chave).toBe('chave-do-post');
    await t.fila.enviarPendentes();
    falhar = false;
    t.avancar(esperaMs(0) + 1);
    await t.fila.enviarPendentes();
    expect(chaves).toEqual(['chave-do-post', 'chave-do-post']);
    expect(await t.fila.listar()).toEqual([]);
  });

  test('CA-03: envio que chega ao servidor mas perde a resposta e depois dá sucesso não cria segundo item', async () => {
    const servidor = new Map<string, CorpoLancamento>();
    let perdeResposta = true;
    const t = montar({
      enviar: async (c, chave) => {
        servidor.set(chave, c); // idempotente: mesma chave, um registro
        if (perdeResposta) {
          perdeResposta = false;
          throw erro(0, 'ERRO_DE_REDE');
        }
      },
    });
    await t.fila.enfileirar(corpo());
    await t.fila.enviarPendentes();
    t.avancar(esperaMs(0) + 1);
    await t.fila.enviarPendentes();
    expect(servidor.size).toBe(1);
    expect(await t.fila.listar()).toEqual([]);
  });

  test('CA-09: erro de rede mantém PENDENTE, incrementa tentativas e agenda a próxima com esperaMs', async () => {
    const t = montar({
      enviar: async () => {
        throw erro(503, 'INDISPONIVEL');
      },
    });
    await t.fila.enfileirar(corpo());
    const r = await t.fila.enviarPendentes();
    expect(r).toMatchObject({ enviados: 0, repetir: 1 });
    const [item] = await t.fila.listar();
    expect(item).toMatchObject({ estado: 'PENDENTE', tentativas: 1 });
    expect(item?.proximaTentativaEm).toBe(
      new Date(Date.parse('2026-12-17T12:00:00Z') + esperaMs(0)).toISOString(),
    );
  });

  test('CA-09: item com proximaTentativaEm futuro não é enviado', async () => {
    let n = 0;
    const t = montar({
      enviar: async () => {
        n++;
        throw erro(0, 'ERRO_DE_REDE');
      },
    });
    await t.fila.enfileirar(corpo());
    await t.fila.enviarPendentes();
    await t.fila.enviarPendentes();
    expect(n).toBe(1);
    t.avancar(esperaMs(0) + 1);
    await t.fila.enviarPendentes();
    expect(n).toBe(2);
  });

  test('CA-02: item em espera bloqueia os seguintes para manter a ordem de criação', async () => {
    const enviados: string[] = [];
    let falharA = true;
    const t = montar({
      enviar: async (c) => {
        if (c.estabelecimento === 'A' && falharA) throw erro(0, 'ERRO_DE_REDE');
        enviados.push(c.estabelecimento);
      },
    });
    await t.fila.enfileirar(corpo('A'));
    t.avancar(1000);
    await t.fila.enfileirar(corpo('B'));
    await t.fila.enviarPendentes(); // A falha e entra em espera
    falharA = false;
    await t.fila.enviarPendentes(); // A ainda em espera: B não passa na frente
    expect(enviados).toEqual([]);
    t.avancar(esperaMs(0) + 1);
    await t.fila.enviarPendentes();
    expect(enviados).toEqual(['A', 'B']);
  });

  test('CA-07: duplicidade vira ATENCAO e não bloqueia o próximo item', async () => {
    const enviados: string[] = [];
    const t = montar({
      enviar: async (c) => {
        if (c.estabelecimento === 'A' && !c.confirmarDuplicidade)
          throw erro(409, 'POSSIVEL_DUPLICIDADE', 'Já existe.');
        enviados.push(`${c.estabelecimento}:${c.confirmarDuplicidade}`);
      },
    });
    await t.fila.enfileirar(corpo('A'));
    t.avancar(1000);
    await t.fila.enfileirar(corpo('B'));
    const r = await t.fila.enviarPendentes();
    expect(r).toMatchObject({ enviados: 1, atencao: 1 });
    expect(enviados).toEqual(['B:false']);
    const [a] = await t.fila.listar();
    expect(a).toMatchObject({ estado: 'ATENCAO', motivo: 'Já existe.' });
    await t.fila.reenviar(a?.id ?? '', { confirmarDuplicidade: true });
    await t.fila.enviarPendentes();
    expect(enviados).toEqual(['B:false', 'A:true']);
    expect(await t.fila.listar()).toEqual([]);
  });

  test('CA-08: 4xx vira ATENCAO com a mensagem; reenviar com corpo corrigido mantém a chave', async () => {
    const chaves: string[] = [];
    const t = montar({
      enviar: async (c, chave) => {
        chaves.push(chave);
        if (c.meioPagamentoId === 1) throw erro(422, 'VALIDACAO', 'Meio de pagamento inativo.');
      },
    });
    const enf = await t.fila.enfileirar(corpo());
    await t.fila.enviarPendentes();
    const [item] = await t.fila.listar();
    expect(item).toMatchObject({ estado: 'ATENCAO', motivo: 'Meio de pagamento inativo.' });
    await t.fila.reenviar(item?.id ?? '', { corpo: { ...corpo(), meioPagamentoId: 2 } });
    await t.fila.enviarPendentes();
    expect(new Set(chaves).size).toBe(1);
    expect(enf.ok && chaves[1]).toBe(enf.ok ? enf.item.chave : '');
    expect(await t.fila.listar()).toEqual([]);
  });

  test('CA-06: PAUSAR_SESSAO interrompe o envio, mantém todos os itens e devolve pausadoPorSessao', async () => {
    const t = montar({
      enviar: async () => {
        throw erro(401, 'SESSAO_INVALIDA');
      },
    });
    await t.fila.enfileirar(corpo('A'));
    t.avancar(1000);
    await t.fila.enfileirar(corpo('B'));
    const r = await t.fila.enviarPendentes();
    expect(r.pausadoPorSessao).toBe(true);
    const itens = await t.fila.listar();
    expect(itens.map((i) => i.estado)).toEqual(['PENDENTE', 'PENDENTE']);
    expect(itens.map((i) => i.tentativas)).toEqual([0, 0]);
  });

  test('item ENVIANDO deixado por um fechamento volta a PENDENTE e é enviado', async () => {
    const t = montar();
    const enf = await t.fila.enfileirar(corpo());
    if (!enf.ok) throw new Error('falhou');
    await t.armazem.atualizar({ ...enf.item, estado: 'ENVIANDO' });
    const r = await t.fila.enviarPendentes();
    expect(r.enviados).toBe(1);
  });

  test('CA-12: o item acima do limite devolve CHEIA e não grava', async () => {
    const t = montar();
    for (let i = 0; i < LIMITE_ITENS; i++) {
      t.avancar(1);
      expect((await t.fila.enfileirar(corpo(`L${i}`))).ok).toBe(true);
    }
    const r = await t.fila.enfileirar(corpo('extra'));
    expect(r).toEqual({ ok: false, motivo: 'CHEIA' });
    expect((await t.fila.listar()).length).toBe(LIMITE_ITENS);
  });

  test('CA-13: armazém indisponível devolve INDISPONIVEL', async () => {
    const t = montar({ armazem: criarArmazemMemoria({ disponivel: false }) });
    expect(await t.fila.enfileirar(corpo())).toEqual({ ok: false, motivo: 'INDISPONIVEL' });
  });

  test('CA-13: falha de gravação (cota) devolve INDISPONIVEL sem lançar', async () => {
    const base = criarArmazemMemoria();
    const t = montar({
      armazem: {
        ...base,
        adicionar: async () => {
          throw new Error('QuotaExceededError');
        },
      },
    });
    expect(await t.fila.enfileirar(corpo())).toEqual({ ok: false, motivo: 'INDISPONIVEL' });
  });

  test('CA-10: dois usuários no mesmo armazém não enxergam os itens um do outro', async () => {
    const armazem = criarArmazemMemoria();
    const a = montar({ armazem, usuarioId: '1' });
    const b = montar({ armazem, usuarioId: '2' });
    await a.fila.enfileirar(corpo('do A'));
    expect(await b.fila.listar()).toEqual([]);
    const r = await b.fila.enviarPendentes();
    expect(r.enviados).toBe(0);
    expect(b.chamadas).toEqual([]);
    expect((await a.fila.listar()).length).toBe(1);
  });

  test('idosos devolve itens com mais de 25 dias', async () => {
    const t = montar();
    await t.fila.enfileirar(corpo('velho'));
    t.avancar((AVISO_DIAS + 1) * 86_400_000);
    await t.fila.enfileirar(corpo('novo'));
    expect((await t.fila.idosos()).map((i) => i.corpo.estabelecimento)).toEqual(['velho']);
  });

  test('descartar remove o item; apagarTudo remove só os do usuário', async () => {
    const armazem = criarArmazemMemoria();
    const a = montar({ armazem, usuarioId: '1' });
    const b = montar({ armazem, usuarioId: '2' });
    const enf = await a.fila.enfileirar(corpo('A1'));
    await a.fila.enfileirar(corpo('A2'));
    await b.fila.enfileirar(corpo('B1'));
    if (enf.ok) await a.fila.descartar(enf.item.id);
    expect((await a.fila.listar()).length).toBe(1);
    await a.fila.apagarTudo();
    expect(await a.fila.listar()).toEqual([]);
    expect((await b.fila.listar()).length).toBe(1);
  });
});
