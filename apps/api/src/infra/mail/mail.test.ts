import { describe, expect, test } from 'bun:test';
import nodemailer from 'nodemailer';
import { carregarAmbiente } from '../../config/ambiente';
import { criarMailSender } from './criar-mail-sender';
import { MailSenderNulo } from './mail-nulo';
import { MailSenderSmtp } from './mail-smtp';

const amb = carregarAmbiente({ DATABASE_URL: 'oracle://u:p@h/S', JWT_SECRET: 'x'.repeat(32) });

describe('e-mail', () => {
  test('SMTP envia com o remetente configurado', async () => {
    const transporte = nodemailer.createTransport({ jsonTransport: true });
    const enviados: { from?: string; to?: string }[] = [];
    const original = transporte.sendMail.bind(transporte);
    transporte.sendMail = ((m: { from?: string; to?: string }) => {
      enviados.push(m);
      return original(m);
    }) as typeof transporte.sendMail;
    const s = new MailSenderSmtp(transporte, 'Extrato <no-reply@x>');
    expect(s.disponivel).toBe(true);
    await s.enviar({ para: 'a@x.com', assunto: 'Oi', texto: 'corpo' });
    expect(enviados[0]?.from).toBe('Extrato <no-reply@x>');
    expect(enviados[0]?.to).toBe('a@x.com');
  });

  test('sem SMTP_HOST o remetente é nulo e indisponível', async () => {
    const s = criarMailSender({ ...amb, SMTP_HOST: undefined });
    expect(s).toBeInstanceOf(MailSenderNulo);
    expect(s.disponivel).toBe(false);
    await s.enviar({ para: 'a@x.com', assunto: 'x', texto: 'y' });
  });

  test('com SMTP_HOST cria o remetente SMTP', () => {
    const s = criarMailSender({ ...amb, SMTP_HOST: 'smtp.x', SMTP_FROM: 'a@x' });
    expect(s).toBeInstanceOf(MailSenderSmtp);
  });
});
