import type { MailSender, MensagemDeEmail, RegistroDeEnvios } from '../../application/mail';

/** Esperas antes da 2ª e da 3ª tentativa (a 1ª é imediata). */
export const ESPERAS_ENTRE_TENTATIVAS_MS: readonly number[] = [2_000, 10_000];

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Opcoes = {
  esperasMs?: readonly number[];
  dormir?: (ms: number) => Promise<void>;
  /** Falha ao gravar o registro nunca muda o resultado do envio. */
  aoFalharRegistro?: (erro: unknown) => void;
};

/**
 * E1: tenta o envio até 3 vezes e grava o desfecho (tipo, status, tentativas, nome do erro). Sem fila
 * persistida: o corpo leva token e não pode ficar guardado (decisão 14 da T2-O4). Depois da última falha
 * relança o erro, para os casos de uso continuarem a registrar o aviso e a informar o admin (RN-EML-01).
 */
export class MailSenderComRegistro implements MailSender {
  constructor(
    private readonly interno: MailSender,
    private readonly registro: RegistroDeEnvios,
    private readonly opcoes: Opcoes = {},
  ) {}

  get disponivel(): boolean {
    return this.interno.disponivel;
  }

  async enviar(m: MensagemDeEmail): Promise<void> {
    if (!this.interno.disponivel) return this.interno.enviar(m);
    const esperas = this.opcoes.esperasMs ?? ESPERAS_ENTRE_TENTATIVAS_MS;
    const pausa = this.opcoes.dormir ?? dormir;
    const total = esperas.length + 1;
    let ultimo: unknown;
    for (let tentativa = 1; tentativa <= total; tentativa++) {
      try {
        await this.interno.enviar(m);
        await this.gravar(m, 'ENVIADO', tentativa, null);
        return;
      } catch (erro) {
        ultimo = erro;
        if (tentativa < total) await pausa(esperas[tentativa - 1] as number);
      }
    }
    await this.gravar(m, 'FALHOU', total, ultimo instanceof Error ? ultimo.name.slice(0, 80) : 'Erro');
    throw ultimo;
  }

  private async gravar(
    m: MensagemDeEmail,
    status: 'ENVIADO' | 'FALHOU',
    tentativas: number,
    erro: string | null,
  ): Promise<void> {
    try {
      await this.registro.registrar({
        tipo: m.tipo ?? 'AVISO',
        usuarioId: m.usuarioId ?? null,
        status,
        tentativas,
        erro,
      });
    } catch (e) {
      this.opcoes.aoFalharRegistro?.(e);
    }
  }
}
