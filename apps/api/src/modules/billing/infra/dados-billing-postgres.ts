import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { isoOuNulo } from '../../../infra/postgres/linhas';
import type { Relogio } from '../../../shared-kernel';
import { encerrarAssinaturaNoGateway } from '../application/encerrar-assinatura';
import { criarRepositoriosBilling } from './repositorios-postgres';

const TODAS = 100_000;

/**
 * Decisão 16: a exclusão da conta não espera o gateway. O cancelamento entra na fila na mesma transação, e as
 * cobranças ficam sem vínculo, só como registro contábil.
 */
export class DadosBillingPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  constructor(private readonly relogio: Relogio) {}

  async exportar(cx: Conexao, usuarioId: number) {
    const cobrancas = await criarRepositoriosBilling(cx).cobrancas.listar({ usuarioId, limite: TODAS });
    return {
      cobrancas: cobrancas.reverse().map((c) => ({
        id: c.id,
        plano: c.planoNome,
        meio: c.meio,
        status: c.status,
        valor: c.valor,
        criadoEm: c.criadoEm.toISOString(),
        pagoEm: isoOuNulo(c.pagoEm),
        periodoInicio: isoOuNulo(c.periodoInicio),
        periodoFim: isoOuNulo(c.periodoFim),
        observacao: c.observacao,
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    const repos = criarRepositoriosBilling(cx);
    await encerrarAssinaturaNoGateway(repos, usuarioId, this.relogio.agora());
    await repos.cobrancas.desvincular(usuarioId);
  }
}
