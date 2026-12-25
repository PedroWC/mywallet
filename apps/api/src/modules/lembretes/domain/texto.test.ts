import { describe, expect, test } from 'bun:test';
import { textoDoLembrete } from './texto';
import type { Vencimento } from './vencimentos';

const v = (tipo: Vencimento['tipo'], nome: string, venceEm: string): Vencimento => ({
  tipo,
  referenciaId: 1,
  nome,
  referenteA: venceEm,
  venceEm,
});

describe('texto do lembrete (RN-LEM-01, RN-LEM-07)', () => {
  test('LEM CA-07: um e-mail com tudo, por data e nome, e o link para desligar', () => {
    const { assunto, texto } = textoDoLembrete(
      [
        v('FIXO', 'Internet', '2027-01-10'),
        v('FATURA', 'C6', '2027-01-10'),
        v('FIXO', 'Água', '2027-01-10'),
        v('FIXO', 'Zeladoria', '2027-01-08'),
      ],
      'https://extrato.dev',
    );
    expect(assunto).toBe('Vencimentos dos próximos dias');
    expect(texto).toBe(
      [
        'Olá!',
        '',
        'Vence nos próximos dias:',
        '- Zeladoria: 08/01/2027',
        '- Água: 10/01/2027',
        '- Fatura C6: 10/01/2027',
        '- Internet: 10/01/2027',
        '',
        'Veja os detalhes no app: https://extrato.dev',
        'Para parar de receber: https://extrato.dev/mais/configuracoes',
        '',
      ].join('\n'),
    );
  });

  test('LEM CA-11: nome com quebra de linha ou controle vira uma linha só, e nenhum valor aparece', () => {
    const { assunto, texto } = textoDoLembrete(
      [v('FATURA', 'C6\r\nBcc: x\u2028y\u0000z', '2027-01-10')],
      'https://extrato.dev',
    );
    expect(texto).toContain('\n- Fatura C6 Bcc: x y z: 10/01/2027\n');
    expect(texto.split('\n')).toHaveLength(8);
    expect(assunto + texto).not.toContain('R$');
  });
});
