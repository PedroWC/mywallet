import { describe, expect, mock, test } from 'bun:test';
import type { Auditor } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import { CasoDeUsoIdentity, type DepsIdentity, desfechoComTeto, TETO_ENVIO_EMAIL_MS } from './deps';

type Cx = { id: string };
const ctx: ContextoExecucao = { usuarioId: null, papel: null, requestId: 'r' };
type Entrada = { falhar?: boolean; lancar?: boolean; atraso?: number; efeito: () => Promise<void> };

function montar() {
  const estado = { uowTerminou: false };
  const uow = {
    async executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>): Promise<Result<T, E>> {
      estado.uowTerminou = false;
      const r = await fn({ id: 'cx' });
      estado.uowTerminou = true;
      return r;
    },
  };
  const aviso = mock((_mensagem: string, _extra?: Record<string, unknown>) => {});
  const deps = { log: { aviso } } as unknown as DepsIdentity<Cx>;
  const auditor = (): Auditor => ({ registrar: async () => {} });
  return { estado, aviso, caso: new Teste(uow, auditor, deps) };
}

class Teste extends CasoDeUsoIdentity<Entrada, string, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(entrada: Entrada): Promise<Result<string>> {
    this.aposCommit(entrada.efeito, { mensagem: 'Efeito falhou', extra: { usuarioId: 7 } });
    if (entrada.atraso) await Bun.sleep(entrada.atraso);
    if (entrada.lancar) throw new Error('commit falhou');
    return entrada.falhar ? falha(new ErroDeNegocio('REGRA', 'X', 'x')) : ok('feito');
  }
}

const aguardar = () => Bun.sleep(5);

describe('CasoDeUsoIdentity: efeitos pós-commit', () => {
  test('efeito roda só depois que a UoW terminou ok', async () => {
    const { estado, caso } = montar();
    const visto: boolean[] = [];
    const r = await caso.rodar(
      {
        efeito: async () => {
          visto.push(estado.uowTerminou);
        },
      },
      ctx,
    );
    expect(r.ok).toBe(true);
    expect(visto).toEqual([true]);
  });

  test('falha (rollback) ou exceção na UoW não dispara o efeito', async () => {
    const { caso } = montar();
    const efeito = mock(async () => {});
    expect((await caso.rodar({ falhar: true, efeito }, ctx)).ok).toBe(false);
    await expect(caso.rodar({ lancar: true, efeito }, ctx)).rejects.toThrow('commit falhou');
    await aguardar();
    expect(efeito).not.toHaveBeenCalled();
  });

  test('efeito que rejeita é registrado no log sem afetar o resultado', async () => {
    const { aviso, caso } = montar();
    const erro = Object.assign(new Error('falhou: segredo@x.com token-123'), { code: 'ECONNECTION' });
    const r = await caso.rodar({ efeito: () => Promise.reject(erro) }, ctx);
    expect(r).toEqual(ok('feito'));
    await aguardar();
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(aviso.mock.calls[0]).toEqual([
      'Efeito falhou',
      { usuarioId: 7, erro: 'Error', codigo: 'ECONNECTION' },
    ]);
  });

  test('efeito que lança de forma síncrona também é registrado', async () => {
    const { aviso, caso } = montar();
    const r = await caso.rodar(
      {
        efeito: () => {
          throw new TypeError('x');
        },
      },
      ctx,
    );
    expect(r.ok).toBe(true);
    await aguardar();
    expect(aviso.mock.calls[0]?.[1]).toEqual({ usuarioId: 7, erro: 'TypeError' });
  });

  test('rodar não espera o efeito', async () => {
    const { caso } = montar();
    const r = await caso.rodar({ efeito: () => new Promise<void>(() => {}) }, ctx);
    expect(r.ok).toBe(true);
  });

  test('a fila é por execução: chamadas concorrentes não se misturam', async () => {
    const { caso } = montar();
    const chamados: string[] = [];
    const efeito = (nome: string) => async () => {
      chamados.push(nome);
    };
    const [a, b] = await Promise.all([
      caso.rodar({ falhar: true, atraso: 20, efeito: efeito('falhou') }, ctx),
      caso.rodar({ atraso: 5, efeito: efeito('ok') }, ctx),
    ]);
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(true);
    await aguardar();
    expect(chamados).toEqual(['ok']);
  });
});

describe('desfechoComTeto (I-2: SMTP que não responde)', () => {
  test('o teto padrão é de 15 s', () => {
    expect(TETO_ENVIO_EMAIL_MS).toBe(15_000);
  });

  test('envio que termina antes do teto devolve o desfecho', async () => {
    expect(await desfechoComTeto(Promise.resolve(true), 50)).toBe(true);
    expect(await desfechoComTeto(Promise.resolve(false), 50)).toBe(false);
  });

  test('envio que nunca resolve vira false ao estourar o teto', async () => {
    const inicio = performance.now();
    expect(await desfechoComTeto(new Promise<boolean>(() => {}), 20)).toBe(false);
    expect(performance.now() - inicio).toBeLessThan(1_000);
  });
});
