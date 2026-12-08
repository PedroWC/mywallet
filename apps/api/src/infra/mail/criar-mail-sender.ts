import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { Ambiente } from '../../config/ambiente';
import type { MailSender } from '../../modules/identity/domain/portas';
import { MailSenderNulo } from './mail-nulo';
import { MailSenderSmtp } from './mail-smtp';

/** Com credenciais e sem TLS direto (465), exige STARTTLS para nunca mandar a senha em claro. */
export function opcoesSmtp(amb: Ambiente): SMTPTransport.Options {
  const secure = amb.SMTP_PORT === 465;
  return {
    host: amb.SMTP_HOST,
    port: amb.SMTP_PORT,
    secure,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    ...(amb.SMTP_USER
      ? { auth: { user: amb.SMTP_USER, pass: amb.SMTP_PASS ?? '' }, ...(secure ? {} : { requireTLS: true }) }
      : {}),
  };
}

export function criarMailSender(amb: Ambiente): MailSender {
  if (!amb.SMTP_HOST || !amb.SMTP_FROM) return new MailSenderNulo();
  return new MailSenderSmtp(nodemailer.createTransport(opcoesSmtp(amb)), amb.SMTP_FROM);
}
