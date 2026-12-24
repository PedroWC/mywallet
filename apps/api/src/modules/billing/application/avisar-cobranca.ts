import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { MailSender } from '../../../application/mail';
import { ok } from '../../../shared-kernel';
import { avisosDevidos, DIAS_DE_AVISO_DO_FIM } from '../domain/avisos';
import { somarDias } from '../domain/periodo';
import type { AvisoAEnviar } from '../domain/repositorios';
import type { DepsBilling } from './deps';
import { encerrarAssinaturaNoGateway } from './encerrar-assinatura';
import { textoDoAviso } from './textos-dos-avisos';

/** Maior carência que o admin pode configurar, mais o primeiro lembrete: ninguém fica fora da janela. */
const JANELA_DIAS = 35;
const POR_LOTE = 50;

/** C4: fim da carência no cartão e avisos por e-mail (RN-COB-10). Pode rodar em mais de uma instância. */
export class AvisadorDeCobranca<Cx> {
  constructor(
    private readonly uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBilling<Cx>,
    private readonly mail: MailSender,
    private readonly appUrl: string,
    private readonly aviso: (mensagem: string, extra: Record<string, unknown>) => void,
  ) {}

  async rodar(): Promise<void> {
    await this.encerrarVencidas();
    await this.registrarDevidos();
    await this.enviarPendentes();
  }

  /**
   * Decisão 14: passada a carência, o cartão não pode mais ser cobrado (CA-I02). A assinatura feita depois do
   * vencimento é de quem está voltando, e fica.
   */
  private async encerrarVencidas(): Promise<void> {
    const vivas = await this.tx((cx) => this.deps.repos(cx).assinaturas.aConferir());
    for (const { usuarioId, criadoEm } of vivas) {
      if (usuarioId === null) continue;
      await this.tx(async (cx) => {
        const agora = this.deps.relogio.agora();
        const conta = await this.deps.vigencia(cx).travar(usuarioId);
        const v = conta?.vigencia;
        if (v?.origem === 'PAGA' && v.fimEm && v.fimEm <= agora && criadoEm <= v.fimEm) {
          await encerrarAssinaturaNoGateway(this.deps.repos(cx), usuarioId, agora);
        }
      });
    }
  }

  private async registrarDevidos(): Promise<void> {
    await this.tx(async (cx) => {
      const agora = this.deps.relogio.agora();
      const repos = this.deps.repos(cx);
      const contas = await this.deps
        .vigencia(cx)
        .comFimEntre(somarDias(agora, -DIAS_DE_AVISO_DO_FIM), somarDias(agora, JANELA_DIAS));
      for (const { usuarioId, vigencia } of contas) {
        const renova = (await repos.assinaturas.viva(usuarioId))?.status === 'AUTORIZADA';
        for (const a of avisosDevidos(vigencia, renova, agora)) {
          await repos.avisos.registrar({ usuarioId, ...a }, agora);
        }
      }
    });
  }

  /** No máximo uma vez: o aviso é dado como enviado antes de sair, e o remetente já tenta 3 vezes (E1). */
  async enviarPendentes(): Promise<void> {
    if (!this.mail.disponivel) return;
    for (;;) {
      const lote = await this.tx((cx) =>
        this.deps.repos(cx).avisos.retirar(POR_LOTE, this.deps.relogio.agora()),
      );
      for (const a of lote) await this.enviar(a);
      if (lote.length < POR_LOTE) return;
    }
  }

  private async enviar(a: AvisoAEnviar): Promise<void> {
    const para = await this.tx((cx) => this.deps.vigencia(cx).emailDaConta(a.usuarioId));
    const texto = textoDoAviso(a, new URL('/mais/plano', this.appUrl).toString());
    if (!para || !texto) return;
    try {
      await this.mail.enviar({ para, ...texto, tipo: 'AVISO', usuarioId: a.usuarioId });
    } catch (erro) {
      this.aviso('falha ao enviar aviso de cobrança', {
        usuario_id: a.usuarioId,
        aviso: a.tipo,
        erro: erro instanceof Error ? erro.name : 'desconhecido',
      });
    }
  }

  private async tx<T>(fn: (cx: Cx) => Promise<T>): Promise<T> {
    const r = await this.uow.executar<T, never>(async (cx) => ok(await fn(cx)));
    return (r as { valor: T }).valor;
  }
}
