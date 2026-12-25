import { expect, test } from 'bun:test';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { MailSender } from '../../../application/mail';
import { Competencia } from '../../../shared-kernel';
import type { PortasDeLembrete } from '../domain/portas';
import { EnviarLembretes } from './enviar-lembretes';

/** Contas de 1 a `total`, cada uma com um fixo que vence amanhã. `falha` diz quais envios caem. */
function montar(total: number, falha: (tentativa: number) => boolean) {
  const registradas: number[] = [];
  const avisos: string[] = [];
  let tentativas = 0;
  const portas = {
    contas: async (_cx: null, depoisDe: number, limite: number) =>
      Array.from({ length: total }, (_, i) => i + 1)
        .filter((id) => id > depoisDe)
        .slice(0, limite)
        .map((usuarioId) => ({ usuarioId, fuso: 'America/Campo_Grande', faturas: false, fixos: true })),
    emailDaConta: async () => 'pessoa@example.com',
    fixos: async () => [{ id: 1, nome: 'Aluguel', diaMes: 11, inicio: Competencia.de(2026, 1), fim: null }],
    registrar: async (_cx: null, usuarioId: number, v: unknown[]) => {
      registradas.push(usuarioId);
      return v;
    },
  } as unknown as PortasDeLembrete<null>;
  const uow = { executar: (fn: (cx: null) => unknown) => fn(null) } as unknown as UnidadeDeTrabalho<null>;
  const mail = {
    disponivel: true,
    enviar: async () => {
      if (falha(++tentativas)) throw new Error('SMTP fora');
    },
  } as unknown as MailSender;
  const rotina = new EnviarLembretes(
    uow,
    portas,
    mail,
    { agora: () => new Date('2026-06-10T15:00:00Z'), hoje: () => '2026-06-10' },
    'http://localhost',
    { info: () => {}, warn: (_o, mensagem) => avisos.push(mensagem) },
  );
  return { rotina, registradas, avisos };
}

test('LEM RN-LEM-04: três envios seguidos com falha param a rodada, e as outras contas não gastam o aviso', async () => {
  const { rotina, registradas, avisos } = montar(60, () => true);
  await rotina.rodar();
  expect(registradas).toEqual([1, 2, 3]);
  expect(avisos.at(-1)).toBe('rodada de lembretes interrompida por falhas seguidas');
});

test('LEM RN-LEM-04: falhas isoladas não param a rodada', async () => {
  const { rotina, registradas } = montar(60, (n) => n % 3 !== 0);
  await rotina.rodar();
  expect(registradas).toHaveLength(60);
});
