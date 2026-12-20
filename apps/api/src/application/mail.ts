export type TipoDeEmail = 'CONVITE' | 'REDEFINICAO' | 'AVISO';

export type MensagemDeEmail = {
  para: string;
  assunto: string;
  texto: string;
  /** Só para o registro do desfecho (E1); nunca vai ao SMTP. */
  tipo?: TipoDeEmail;
  usuarioId?: number | null;
};

/** Porta de envio de e-mail, compartilhada entre módulos; implementações em `infra/mail`. */
export interface MailSender {
  readonly disponivel: boolean;
  enviar(m: MensagemDeEmail): Promise<void>;
}

/** Desfecho de um envio. Nunca leva o endereço de destino, o assunto nem o corpo (RNF-09, RNF-11). */
export type DesfechoDeEnvio = {
  tipo: TipoDeEmail;
  usuarioId: number | null;
  status: 'ENVIADO' | 'FALHOU';
  tentativas: number;
  /** Nome do erro, sem mensagem: o SMTP pode ecoar o endereço. */
  erro: string | null;
};

export interface RegistroDeEnvios {
  registrar(d: DesfechoDeEnvio): Promise<void>;
}
