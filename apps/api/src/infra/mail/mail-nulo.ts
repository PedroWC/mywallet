import type { MailSender } from '../../modules/identity/domain/portas';

export class MailSenderNulo implements MailSender {
  readonly disponivel = false;

  async enviar(): Promise<void> {}
}
