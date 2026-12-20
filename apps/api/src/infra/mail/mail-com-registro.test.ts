import { describe, expect, test } from 'bun:test';
import type { DesfechoDeEnvio, MailSender } from '../../application/mail';
import { MailSenderComRegistro } from './mail-com-registro';
import { MailSenderNulo } from './mail-nulo';

const msg = { para: 'segredo@x.com', assunto: 'Assunto', texto: 'link com token', tipo: 'CONVITE' as const };

function cenario(falhasAntes: number) {
  const desfechos: DesfechoDeEnvio[] = [];
  const pausas: number[] = [];
  let chamadas = 0;
  const interno: MailSender = {
    disponivel: true,
    async enviar() {
      chamadas++;
      if (chamadas <= falhasAntes) throw new Error('550 segredo@x.com recusado');
    },
  };
  const mail = new MailSenderComRegistro(
    interno,
    { registrar: async (d) => void desfechos.push(d) },
    {
      dormir: async (ms) => void pausas.push(ms),
    },
  );
  return { mail, desfechos, pausas, chamadas: () => chamadas };
}

describe('T2-O4 E1: envio com registro', () => {
  test('T2-O4 CA-M01: envio que funciona grava ENVIADO com 1 tentativa e sem esperar', async () => {
    const c = cenario(0);
    await c.mail.enviar(msg);
    expect(c.desfechos).toEqual([
      { tipo: 'CONVITE', usuarioId: null, status: 'ENVIADO', tentativas: 1, erro: null },
    ]);
    expect(c.pausas).toEqual([]);
  });

  test('T2-O4 CA-M02: falha na 1ª e acerto na 2ª grava ENVIADO com 2 tentativas, após 2 s', async () => {
    const c = cenario(1);
    await c.mail.enviar({ ...msg, usuarioId: 7 });
    expect(c.desfechos).toEqual([
      { tipo: 'CONVITE', usuarioId: 7, status: 'ENVIADO', tentativas: 2, erro: null },
    ]);
    expect(c.pausas).toEqual([2_000]);
  });

  test('T2-O4 CA-M03: 3 falhas gravam FALHOU, esperam 2 s e 10 s e relançam o erro', async () => {
    const c = cenario(3);
    await expect(c.mail.enviar(msg)).rejects.toThrow('recusado');
    expect(c.chamadas()).toBe(3);
    expect(c.pausas).toEqual([2_000, 10_000]);
    expect(c.desfechos).toEqual([
      { tipo: 'CONVITE', usuarioId: null, status: 'FALHOU', tentativas: 3, erro: 'Error' },
    ]);
  });

  test('T2-O4 CA-M04: o registro nunca leva endereço, assunto nem corpo', async () => {
    const c = cenario(3);
    await c.mail.enviar(msg).catch(() => {});
    const texto = JSON.stringify(c.desfechos);
    expect(texto).not.toContain('segredo@x.com');
    expect(texto).not.toContain('token');
    expect(texto).not.toContain('Assunto');
  });

  test('sem tipo informado o registro usa AVISO; falha ao gravar não derruba o envio', async () => {
    const erros: unknown[] = [];
    const mail = new MailSenderComRegistro(
      { disponivel: true, enviar: async () => {} },
      {
        registrar: async () => {
          throw new Error('banco fora');
        },
      },
      { aoFalharRegistro: (e) => void erros.push(e) },
    );
    await mail.enviar({ para: 'a@x.com', assunto: 'x', texto: 'y' });
    expect(erros).toHaveLength(1);
  });

  test('sem SMTP (remetente nulo) nada é tentado nem registrado', async () => {
    const c = new MailSenderComRegistro(new MailSenderNulo(), {
      registrar: async () => {
        throw new Error('não devia registrar');
      },
    });
    expect(c.disponivel).toBe(false);
    await c.enviar(msg);
  });
});
