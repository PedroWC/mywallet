import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/oracle/conexao';
import { linhas } from '../../../infra/oracle/linhas';

/** Exporta e remove as importações do usuário, sem `hash_arquivo`, mapeamento nem relatório. */
export class DadosImportingOracle implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const importacoes = await linhas<{
      ID: number;
      TIPO: string;
      ARQUIVO_NOME: string;
      STATUS: string;
      LINHAS_LIDAS: number;
      LINHAS_IMPORTADAS: number;
      LINHAS_IGNORADAS: number;
      CRIADO_EM: Date;
    }>(
      cx,
      `SELECT id, tipo, arquivo_nome, status, linhas_lidas, linhas_importadas, linhas_ignoradas, criado_em
       FROM importacao WHERE usuario_id = :usuarioId ORDER BY id`,
      { usuarioId },
    );
    return {
      importacoes: importacoes.map((l) => ({
        id: l.ID,
        tipo: l.TIPO,
        arquivoNome: l.ARQUIVO_NOME,
        status: l.STATUS,
        linhasLidas: l.LINHAS_LIDAS,
        linhasImportadas: l.LINHAS_IMPORTADAS,
        linhasIgnoradas: l.LINHAS_IGNORADAS,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    await cx.execute('DELETE FROM importacao WHERE usuario_id = :usuarioId', { usuarioId });
  }
}
