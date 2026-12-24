import { expect, test } from 'bun:test';
import nodemailer from 'nodemailer';
import { iniciarSmtpFalso } from '../../../test/support/smtp-falso';

test('o SMTP falso do e2e recebe a mensagem com acento e link inteiro', async () => {
  const smtp = iniciarSmtpFalso();
  try {
    const link = `http://localhost:5174/confirmar-cadastro/${'a'.repeat(43)}`;
    await nodemailer
      .createTransport({ host: '127.0.0.1', port: smtp.porta })
      .sendMail({ from: 'x@y.dev', to: 'nova@y.dev', subject: 'Olá', text: `Confirmação:\n${link}\nFim` });
    expect(smtp.mensagens).toHaveLength(1);
    expect(smtp.mensagens[0]?.para).toBe('nova@y.dev');
    expect(smtp.mensagens[0]?.texto).toContain(link);
    expect(smtp.mensagens[0]?.texto).toContain('Confirmação:');
  } finally {
    smtp.parar();
  }
});
