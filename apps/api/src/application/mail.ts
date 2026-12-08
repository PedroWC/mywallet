/** Porta de envio de e-mail, compartilhada entre módulos; implementações em `infra/mail`. */
export interface MailSender {
  readonly disponivel: boolean;
  enviar(m: { para: string; assunto: string; texto: string }): Promise<void>;
}
