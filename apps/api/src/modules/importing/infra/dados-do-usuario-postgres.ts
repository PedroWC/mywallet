import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';

/** Exporta e remove as importações do usuário, sem `hash_arquivo`, mapeamento nem relatório. */
export class DadosImportingPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const importacoes = await consultar<{
      id: number;
      tipo: string;
      arquivo_nome: string;
      status: string;
      linhas_lidas: number;
      linhas_importadas: number;
      linhas_ignoradas: number;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, tipo, arquivo_nome, status, linhas_lidas, linhas_importadas, linhas_ignoradas, criado_em
       FROM importacao WHERE usuario_id = $1 ORDER BY id`,
      [usuarioId],
    );
    return {
      importacoes: importacoes.map((l) => ({
        id: l.id,
        tipo: l.tipo,
        arquivoNome: l.arquivo_nome,
        status: l.status,
        linhasLidas: l.linhas_lidas,
        linhasImportadas: l.linhas_importadas,
        linhasIgnoradas: l.linhas_ignoradas,
        criadoEm: l.criado_em.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    await executar(cx, 'DELETE FROM importacao WHERE usuario_id = $1', [usuarioId]);
  }
}
