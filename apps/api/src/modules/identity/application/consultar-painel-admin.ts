import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import type { PainelOperacional } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { dia: string | null };
export type PontoDeAtencao = {
  codigo:
    | 'ERROS_24H'
    | 'IMPORTACOES_FALHAS_7D'
    | 'USUARIOS_BLOQUEADOS'
    | 'CONVITES_EXPIRADOS'
    | 'EMAIL_FALHAS_24H'
    | 'EMAIL_NAO_CONFIGURADO'
    | 'BACKUP_EXTERNO_ATRASADO'
    | 'PAGAMENTO_FALHANDO';
  quantidade: number;
};
export type PainelAdmin = PainelOperacional & {
  atencao: PontoDeAtencao[];
  geradoEm: Date;
  /** E1: `configurado` é `false` quando a API sobe sem SMTP. */
  email: { configurado: boolean; falhas24h: number };
};

/** O mesmo prazo do healthcheck do serviço de backup (docker/backup/saude.sh). */
const PRAZO_COPIA_EXTERNA_MS = 36 * 3_600_000;

/** 9c: estado operacional do sistema, só com agregados (D-04, RN-USR-08). */
export class ConsultarPainelAdmin<Cx> extends CasoDeUsoIdentity<Entrada, PainelAdmin, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(
    entrada: Entrada,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<PainelAdmin>> {
    if (entrada.dia !== null && !/^\d{4}-\d{2}-\d{2}$/.test(entrada.dia)) {
      return falha(new ErroDeNegocio('VALIDACAO', 'DIA_INVALIDO', 'Use o dia no formato AAAA-MM-DD.'));
    }
    const geradoEm = this.deps.relogio.agora();
    const repos = this.deps.repos(cx);
    await repos.transacao.tornarSomenteLeitura();
    const p = await repos.painel.consultar({ agora: geradoEm, dia: entrada.dia });
    const copia = await this.deps.ultimaCopiaExterna();
    const copiaAtrasada = copia === null || geradoEm.getTime() - copia.getTime() > PRAZO_COPIA_EXTERNA_MS;
    const candidatos: PontoDeAtencao[] = [
      { codigo: 'ERROS_24H', quantidade: p.errosUltimas24h },
      { codigo: 'IMPORTACOES_FALHAS_7D', quantidade: p.importacoesFalhas7d },
      { codigo: 'USUARIOS_BLOQUEADOS', quantidade: p.usuarios.bloqueados },
      { codigo: 'CONVITES_EXPIRADOS', quantidade: p.convites.expirados },
      { codigo: 'EMAIL_FALHAS_24H', quantidade: p.emailFalhas24h },
      { codigo: 'EMAIL_NAO_CONFIGURADO', quantidade: this.deps.mail.disponivel ? 0 : 1 },
      { codigo: 'BACKUP_EXTERNO_ATRASADO', quantidade: copiaAtrasada ? 1 : 0 },
      { codigo: 'PAGAMENTO_FALHANDO', quantidade: p.pagamentosFalhando },
    ];
    return ok({
      ...p,
      geradoEm,
      atencao: candidatos.filter((a) => a.quantidade > 0),
      email: { configurado: this.deps.mail.disponivel, falhas24h: p.emailFalhas24h },
    });
  }
}
