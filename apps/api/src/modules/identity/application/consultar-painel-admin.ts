import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import type { PainelOperacional } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { dia: string | null };
export type PontoDeAtencao = {
  codigo: 'ERROS_24H' | 'IMPORTACOES_FALHAS_7D' | 'USUARIOS_BLOQUEADOS' | 'CONVITES_EXPIRADOS';
  quantidade: number;
};
export type PainelAdmin = PainelOperacional & { atencao: PontoDeAtencao[]; geradoEm: Date };

/** 9c: estado operacional do sistema, só com agregados (D-04, RN-USR-08). */
export class ConsultarPainelAdmin<Cx> extends CasoDeUsoIdentity<Entrada, PainelAdmin, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAdmin(ctx);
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
    const candidatos: PontoDeAtencao[] = [
      { codigo: 'ERROS_24H', quantidade: p.errosUltimas24h },
      { codigo: 'IMPORTACOES_FALHAS_7D', quantidade: p.importacoesFalhas7d },
      { codigo: 'USUARIOS_BLOQUEADOS', quantidade: p.usuarios.bloqueados },
      { codigo: 'CONVITES_EXPIRADOS', quantidade: p.convites.expirados },
    ];
    return ok({ ...p, geradoEm, atencao: candidatos.filter((a) => a.quantidade > 0) });
  }
}
