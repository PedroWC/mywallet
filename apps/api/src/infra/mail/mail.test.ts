import { describe, expect, test } from 'bun:test';
import nodemailer from 'nodemailer';
import { carregarAmbiente } from '../../config/ambiente';
import { criarMailSender, opcoesSmtp } from './criar-mail-sender';
import { MailSenderNulo } from './mail-nulo';
import { MailSenderSmtp } from './mail-smtp';

const amb = carregarAmbiente({ DATABASE_URL: 'postgres://u:p@h/S', JWT_SECRET: 'x'.repeat(32) });

describe('e-mail', () => {
  test('SMTP envia com o remetente configurado', async () => {
    const transporte = nodemailer.createTransport({ jsonTransport: true });
    const enviados: { from?: string; to?: unknown }[] = [];
    const original = transporte.sendMail.bind(transporte);
    transporte.sendMail = ((m: { from?: string; to?: unknown }) => {
      enviados.push(m);
      return original(m as Parameters<typeof original>[0]);
    }) as typeof transporte.sendMail;
    const s = new MailSenderSmtp(transporte, 'Extrato <no-reply@x>');
    expect(s.disponivel).toBe(true);
    await s.enviar({ para: 'a@x.com', assunto: 'Oi', texto: 'corpo' });
    expect(enviados[0]?.from).toBe('Extrato <no-reply@x>');
    expect(enviados[0]?.to).toEqual({ name: '', address: 'a@x.com' });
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

  test('I-2: timeouts de conexão, saudação e socket', () => {
    const o = opcoesSmtp({ ...amb, SMTP_HOST: 'smtp.x', SMTP_FROM: 'a@x' });
    expect(o.connectionTimeout).toBe(10_000);
    expect(o.greetingTimeout).toBe(10_000);
    expect(o.socketTimeout).toBe(15_000);
  });

  test('porta 587 com usuário exige STARTTLS; 465 usa TLS direto; sem usuário não exige', () => {
    const base = { ...amb, SMTP_HOST: 'smtp.x', SMTP_FROM: 'a@x' };
    const comUsuario = opcoesSmtp({ ...base, SMTP_PORT: 587, SMTP_USER: 'u', SMTP_PASS: 'p' });
    expect(comUsuario.secure).toBe(false);
    expect(comUsuario.requireTLS).toBe(true);
    expect(comUsuario.auth).toEqual({ user: 'u', pass: 'p' });
    const tlsDireto = opcoesSmtp({ ...base, SMTP_PORT: 465, SMTP_USER: 'u', SMTP_PASS: 'p' });
    expect(tlsDireto.secure).toBe(true);
    expect(tlsDireto.requireTLS).toBeUndefined();
    const semUsuario = opcoesSmtp({ ...base, SMTP_PORT: 25, SMTP_USER: undefined });
    expect(semUsuario.requireTLS).toBeUndefined();
    expect(semUsuario.auth).toBeUndefined();
  });
});
