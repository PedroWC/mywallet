import type { Papel } from '../../../application/contexto';
import type { VigenciaDaAssinatura, VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { OrigemDaAssinatura, StatusAssinatura } from '../../../shared-kernel';

type Linha = {
  usuario_id: number;
  plano_id: number;
  status: StatusAssinatura;
  origem: OrigemDaAssinatura;
  gratis_ate: Date | null;
  pago_ate: Date | null;
  fim_em: Date | null;
  plano_apos_fim_id: number | null;
  renovacao_cancelada_em: Date | null;
  teste_usado_em: Date | null;
};
const COLUNAS = `usuario_id, plano_id, status, origem, gratis_ate, pago_ate, fim_em, plano_apos_fim_id,
  renovacao_cancelada_em, teste_usado_em`;

function paraVigencia(l: Linha): VigenciaDaConta {
  // A versão anterior da API grava cortesia só em `fim_em`: aqui ela ganha a forma nova.
  const cortesiaAntiga = l.origem === 'PADRAO' && l.fim_em !== null;
  return {
    planoId: l.plano_id,
    origem: cortesiaAntiga ? 'CORTESIA' : l.origem,
    gratisAte: cortesiaAntiga ? l.fim_em : l.gratis_ate,
    pagoAte: l.pago_ate,
    fimEm: l.fim_em,
    planoAposFimId: l.plano_apos_fim_id,
    renovacaoCanceladaEm: l.renovacao_cancelada_em,
    testeUsadoEm: l.teste_usado_em,
  };
}

/** `identity` é dono de `assinatura`; `billing` só a alcança por aqui (decisão 18 da spec T2-O7). */
export class VigenciaDaAssinaturaPostgres implements VigenciaDaAssinatura {
  constructor(private readonly cx: Conexao) {}

  async travar(
    usuarioId: number,
  ): Promise<{ vigencia: VigenciaDaConta; status: StatusAssinatura; papel: Papel } | null> {
    // NO KEY UPDATE: serializa com outra cobrança e com a exclusão da conta, sem segurar os lançamentos dela.
    const [conta] = await consultar<{ papel: Papel }>(
      this.cx,
      'SELECT papel FROM usuario WHERE id = $1 FOR NO KEY UPDATE',
      [usuarioId],
    );
    if (!conta) return null;
    // Conta sem linha vale o plano padrão (RN-PLA-01); passa a ter linha para poder ser travada.
    await executar(
      this.cx,
      `INSERT INTO assinatura (usuario_id, plano_id) SELECT $1, id FROM plano WHERE padrao
       ON CONFLICT (usuario_id) DO NOTHING`,
      [usuarioId],
    );
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM assinatura WHERE usuario_id = $1 FOR UPDATE`,
      [usuarioId],
    );
    return l ? { status: l.status, vigencia: paraVigencia(l), papel: conta.papel } : null;
  }

  async comFimEntre(de: Date, ate: Date): Promise<{ usuarioId: number; vigencia: VigenciaDaConta }[]> {
    const linhas = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM assinatura
        WHERE fim_em BETWEEN $1 AND $2 AND status IN ('ATIVA', 'TESTE')
          AND usuario_id IN (SELECT id FROM usuario WHERE status = 'ATIVO')
        ORDER BY usuario_id`,
      [de, ate],
    );
    return linhas.map((l) => ({ usuarioId: l.usuario_id, vigencia: paraVigencia(l) }));
  }

  async emailDaConta(usuarioId: number): Promise<string | null> {
    const [l] = await consultar<{ email: string }>(this.cx, 'SELECT email FROM usuario WHERE id = $1', [
      usuarioId,
    ]);
    return l?.email ?? null;
  }

  async gravar(usuarioId: number, v: VigenciaDaConta, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `UPDATE assinatura
          SET plano_id = $2, origem = $3, gratis_ate = $4, pago_ate = $5, fim_em = $6, plano_apos_fim_id = $7,
              renovacao_cancelada_em = $8, teste_usado_em = $9, atualizado_em = $10
        WHERE usuario_id = $1`,
      [
        usuarioId,
        v.planoId,
        v.origem,
        v.gratisAte,
        v.pagoAte,
        v.fimEm,
        v.planoAposFimId,
        v.renovacaoCanceladaEm,
        v.testeUsadoEm,
        agora,
      ],
    );
  }
}
