import { describe, expect, test } from 'bun:test';
import { ErroApi } from '../api';
import { criarArmazemMemoria } from './armazem-memoria';
import { comCopiaLocal, temCadastrosLocais } from './cadastros-locais';

describe('cópia local dos cadastros (RF-LAN-13)', () => {
  test('devolve a resposta e grava a cópia em sucesso', async () => {
    const armazem = criarArmazemMemoria();
    const r = await comCopiaLocal({ armazem, usuarioId: '1', chave: 'meios', buscar: async () => [1, 2] });
    expect(r).toEqual([1, 2]);
    expect(await armazem.lerCadastro('1', 'meios')).toEqual([1, 2]);
  });

  test('CA-15: sem rede e sem cópia, relança o erro', async () => {
    const armazem = criarArmazemMemoria();
    const rede = new ErroApi(0, 'ERRO_DE_REDE', 'x');
    await expect(
      comCopiaLocal({
        armazem,
        usuarioId: '1',
        chave: 'meios',
        buscar: async () => {
          throw rede;
        },
      }),
    ).rejects.toBe(rede);
  });

  test('sem rede e com cópia, devolve a cópia', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.gravarCadastro('1', 'meios', [7]);
    const r = await comCopiaLocal<number[]>({
      armazem,
      usuarioId: '1',
      chave: 'meios',
      buscar: async () => {
        throw new ErroApi(0, 'ERRO_DE_REDE', 'x');
      },
    });
    expect(r).toEqual([7]);
  });

  test('erro 500 não usa a cópia', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.gravarCadastro('1', 'meios', [7]);
    const e = new ErroApi(500, 'ERRO_INTERNO', 'x');
    await expect(
      comCopiaLocal({
        armazem,
        usuarioId: '1',
        chave: 'meios',
        buscar: async () => {
          throw e;
        },
      }),
    ).rejects.toBe(e);
  });

  test('falha ao gravar a cópia não derruba a resposta', async () => {
    const base = criarArmazemMemoria();
    const armazem = {
      ...base,
      gravarCadastro: async () => {
        throw new Error('cota');
      },
    };
    expect(await comCopiaLocal({ armazem, usuarioId: '1', chave: 'k', buscar: async () => 5 })).toBe(5);
  });

  test('CA-10: cópia de um usuário não é lida por outro', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.gravarCadastro('1', 'meios', [7]);
    await expect(
      comCopiaLocal({
        armazem,
        usuarioId: '2',
        chave: 'meios',
        buscar: async () => {
          throw new ErroApi(0, 'ERRO_DE_REDE', 'x');
        },
      }),
    ).rejects.toBeInstanceOf(ErroApi);
  });

  test('CA-15: temCadastrosLocais exige padrões, meios e responsáveis', async () => {
    const armazem = criarArmazemMemoria();
    expect(await temCadastrosLocais(armazem, '1')).toBe(false);
    await armazem.gravarCadastro('1', 'padroes', {});
    await armazem.gravarCadastro('1', 'meios', {});
    expect(await temCadastrosLocais(armazem, '1')).toBe(false);
    await armazem.gravarCadastro('1', 'responsaveis', {});
    expect(await temCadastrosLocais(armazem, '1')).toBe(true);
    expect(await temCadastrosLocais(armazem, '2')).toBe(false);
  });
});
