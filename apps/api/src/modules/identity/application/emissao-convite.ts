import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import { type Convite, type StatusConvite, statusDoConvite } from '../domain/convite';
import type { Papel } from '../domain/usuario';
import { CasoDeUsoIdentity, desfechoComTeto, TETO_ENVIO_EMAIL_MS } from './deps';
import { emailConvite } from './mensagens-email';

export interface ConviteResumo {
  id: number;
  email: string;
  papel: Papel;
  status: StatusConvite;
  expiraEm: Date;
  criadoEm: Date;
}

export interface ConviteEmitido {
  convite: ConviteResumo;
  link: string;
  emailEnviado: boolean;
}

export function resumoDoConvite(c: Convite, agora: Date): ConviteResumo {
  return {
    id: c.id,
    email: c.email,
    papel: c.papel,
    status: statusDoConvite(c, agora),
    expiraEm: c.expiraEm,
    criadoEm: c.criadoEm,
  };
}

/**
 * Base de `CriarConvite` e `ReemitirConvite`. O e-mail sai depois do commit (`aposCommit`);
 * `rodar` aguarda o desfecho do envio (até `TETO_ENVIO_EMAIL_MS`) só para informar
 * `emailEnviado` ao admin (UC-02 E2).
 * Falha de envio nunca desfaz o convite.
 */
export abstract class EmissorDeConvite<Entrada, Cx> extends CasoDeUsoIdentity<Entrada, ConviteEmitido, Cx> {
  /** Desfecho do envio de cada saída de `executar`, só conhecido depois do commit. */
  private readonly envios = new WeakMap<ConviteEmitido, Promise<boolean>>();

  protected agendarEnvio(convite: Convite, token: string, agora: Date): ConviteEmitido {
    const link = `${this.deps.appUrl}/convite/${token}`;
    const saida: ConviteEmitido = { convite: resumoDoConvite(convite, agora), link, emailEnviado: false };
    if (this.deps.mail.disponivel) {
      const mensagem = emailConvite(link, convite.expiraEm);
      const para = convite.email;
      let resolver: (enviado: boolean) => void = () => {};
      this.envios.set(
        saida,
        new Promise<boolean>((r) => {
          resolver = r;
        }),
      );
      this.aposCommit(
        async () => {
          try {
            await this.deps.mail.enviar({ para, ...mensagem, tipo: 'CONVITE' });
            resolver(true);
          } catch (erro) {
            resolver(false);
            throw erro; // vira aviso no log, sem e-mail nem link
          }
        },
        { mensagem: 'Falha ao enviar o e-mail de convite', extra: { conviteId: convite.id } },
      );
    }
    return saida;
  }

  override async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<ConviteEmitido>> {
    const r = await super.rodar(entrada, ctx);
    if (!r.ok) return r;
    const envio = this.envios.get(r.valor);
    if (!envio) return ok(r.valor);
    const teto = this.deps.tetoEnvioEmailMs ?? TETO_ENVIO_EMAIL_MS;
    return ok({ ...r.valor, emailEnviado: await desfechoComTeto(envio, teto) });
  }
}
