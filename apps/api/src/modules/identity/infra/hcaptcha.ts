import { z } from 'zod';
import type { VerificadorDeCaptcha } from '../domain/portas';

const URL_SITEVERIFY = 'https://api.hcaptcha.com/siteverify';
const PRAZO_MS = 5_000;
const respostaSchema = z.object({ success: z.boolean() });

type Opcoes = {
  chavePublica: string;
  segredo: string;
  /** Só nos testes; o padrão é o serviço real. */
  url?: string;
  prazoMs?: number;
  aviso: (mensagem: string, extra: Record<string, unknown>) => void;
};

/**
 * A4 (ADR-19): confere o token no hCaptcha. Falha fechada: serviço fora do ar, lento ou com resposta estranha
 * recusa o pedido. O log leva só o tipo do erro, nunca o token nem o segredo. O IP do visitante não é enviado.
 */
export class VerificadorHCaptcha implements VerificadorDeCaptcha {
  readonly chavePublica: string;

  constructor(private readonly o: Opcoes) {
    this.chavePublica = o.chavePublica;
  }

  async verificar(token: string): Promise<boolean> {
    if (token === '') return false;
    try {
      const r = await fetch(this.o.url ?? URL_SITEVERIFY, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: this.o.segredo,
          sitekey: this.o.chavePublica,
          response: token,
        }).toString(),
        signal: AbortSignal.timeout(this.o.prazoMs ?? PRAZO_MS),
      });
      if (!r.ok) throw new Error(`status ${r.status}`);
      return respostaSchema.parse(await r.json()).success;
    } catch (erro) {
      this.o.aviso('hCaptcha indisponivel; pedido recusado', {
        erro: erro instanceof Error ? erro.name : 'desconhecido',
      });
      return false;
    }
  }
}
