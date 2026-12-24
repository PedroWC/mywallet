import type { Transporter } from 'nodemailer';
import type { MailSender } from '../../application/mail';

export class MailSenderSmtp implements MailSender {
  readonly disponivel = true;

  constructor(
    private readonly transporte: Transporter,
    private readonly remetente: string,
  ) {}

  async enviar(m: { para: string; assunto: string; texto: string }): Promise<void> {
    await this.transporte.sendMail({
      from: this.remetente,
      // Como objeto, o endereço não é interpretado como lista de destinatários.
      to: { name: '', address: m.para },
      subject: m.assunto,
      text: m.texto,
    });
  }
}
