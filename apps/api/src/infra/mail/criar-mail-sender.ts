import nodemailer from 'nodemailer';
import type { Ambiente } from '../../config/ambiente';
import type { MailSender } from '../../modules/identity/domain/portas';
import { MailSenderNulo } from './mail-nulo';
import { MailSenderSmtp } from './mail-smtp';

export function criarMailSender(amb: Ambiente): MailSender {
  if (!amb.SMTP_HOST || !amb.SMTP_FROM) return new MailSenderNulo();
  const transporte = nodemailer.createTransport({
    host: amb.SMTP_HOST,
    port: amb.SMTP_PORT,
    secure: amb.SMTP_PORT === 465,
    connectionTimeout: 10_000,
    ...(amb.SMTP_USER ? { auth: { user: amb.SMTP_USER, pass: amb.SMTP_PASS ?? '' } } : {}),
  });
  return new MailSenderSmtp(transporte, amb.SMTP_FROM);
}
