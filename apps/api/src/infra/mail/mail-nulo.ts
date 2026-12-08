import type { MailSender } from '../../application/mail';

export class MailSenderNulo implements MailSender {
  readonly disponivel = false;

  async enviar(): Promise<void> {}
}
