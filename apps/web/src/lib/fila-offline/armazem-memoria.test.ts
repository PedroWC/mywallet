import { describe, expect, test } from 'bun:test';
import { criarArmazemMemoria } from './armazem-memoria';
import type { ItemFila } from './tipos';

const item = (id: string, usuarioId: string, criadoEm: string): ItemFila => ({
  id,
  usuarioId,
  chave: `chave-${id}`,
  corpo: {
    tipo: 'DESPESA',
    valor: 1250,
    estabelecimento: 'Padaria',
    data: '2026-12-17',
    meioPagamentoId: 1,
    responsavelId: 1,
    categoriaId: null,
    observacao: null,
    pagoComReserva: false,
    confirmarDuplicidade: false,
  },
  criadoEm,
  estado: 'PENDENTE',
  motivo: null,
  tentativas: 0,
  proximaTentativaEm: null,
});

describe('armazém em memória (RF-LAN-13)', () => {
  test('CA-10: listar só devolve itens do usuário pedido', async () => {
    const a = criarArmazemMemoria();
    await a.adicionar(item('1', '10', '2026-12-17T10:00:00Z'));
    await a.adicionar(item('2', '20', '2026-12-17T10:01:00Z'));
    expect((await a.listar('10')).map((i) => i.id)).toEqual(['1']);
    expect((await a.listar('20')).map((i) => i.id)).toEqual(['2']);
  });

  test('listar devolve em ordem de criadoEm', async () => {
    const a = criarArmazemMemoria();
    await a.adicionar(item('b', '10', '2026-12-17T10:05:00Z'));
    await a.adicionar(item('a', '10', '2026-12-17T10:00:00Z'));
    expect((await a.listar('10')).map((i) => i.id)).toEqual(['a', 'b']);
  });

  test('apagarDoUsuario remove fila e cadastros daquele usuário e preserva os do outro', async () => {
    const a = criarArmazemMemoria();
    await a.adicionar(item('1', '10', '2026-12-17T10:00:00Z'));
    await a.adicionar(item('2', '20', '2026-12-17T10:00:00Z'));
    await a.gravarCadastro('10', 'padroes', { x: 1 });
    await a.gravarCadastro('20', 'padroes', { x: 2 });
    await a.apagarDoUsuario('10');
    expect(await a.listar('10')).toEqual([]);
    expect(await a.lerCadastro('10', 'padroes')).toBeNull();
    expect((await a.listar('20')).length).toBe(1);
    expect(await a.lerCadastro('20', 'padroes')).toEqual({ x: 2 });
  });

  test('gravarCadastro e lerCadastro fazem ida e volta por usuário', async () => {
    const a = criarArmazemMemoria();
    await a.gravarCadastro('10', 'meios', [1, 2]);
    expect(await a.lerCadastro('10', 'meios')).toEqual([1, 2]);
    expect(await a.lerCadastro('20', 'meios')).toBeNull();
  });

  test('atualizar e remover alteram só o item indicado', async () => {
    const a = criarArmazemMemoria();
    const i = item('1', '10', '2026-12-17T10:00:00Z');
    await a.adicionar(i);
    await a.atualizar({ ...i, estado: 'ATENCAO', motivo: 'x' });
    expect((await a.listar('10'))[0]?.estado).toBe('ATENCAO');
    await a.remover('1');
    expect(await a.listar('10')).toEqual([]);
  });
});
