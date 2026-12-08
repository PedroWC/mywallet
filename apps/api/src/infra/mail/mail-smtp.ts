import type { Transporter } from 'nodemailer';
import type { MailSender } from '../../modules/identity/domain/portas';

export class MailSenderSmtp implements MailSender {
  readonly disponivel = true;

  constructor(
    private readonly transporte: Transporter,
    private readonly remetente: string,
  ) {}

  async enviar(m: { para: string; assunto: string; texto: string }): Promise<void> {
    await this.transporte.sendMail({
      from: this.remetente,
      to: m.para,
      subject: m.assunto,
      text: m.texto,
    });
  }
}
