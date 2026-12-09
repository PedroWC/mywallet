import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import type { DadosImportacao, RepositorioImportacoes } from '../domain';

const clob = (val: string) => ({ val, type: oracledb.DB_TYPE_CLOB });

export class ImportacaoRepositorioOracle implements RepositorioImportacoes {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async registrar(d: DadosImportacao): Promise<number> {
    const r = await this.cx.execute(
      `INSERT INTO importacao (usuario_id, tipo, arquivo_nome, hash_arquivo, status, linhas_lidas,
         linhas_importadas, linhas_ignoradas, mapeamento, relatorio)
       VALUES (:usuarioId, 'XLSX', :arquivoNome, :hash, 'CONCLUIDA', :lidas, :importadas, :ignoradas,
         :mapeamento, :relatorio)
       RETURNING id INTO :id`,
      {
        usuarioId: this.usuarioId,
        arquivoNome: d.arquivoNome,
        hash: d.hashArquivo,
        lidas: d.linhasLidas,
        importadas: d.linhasImportadas,
        ignoradas: d.linhasIgnoradas,
        mapeamento: clob(d.mapeamento),
        relatorio: clob(d.relatorio),
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    return (r.outBinds as { id: number[] }).id[0] as number;
  }

  async concluir(id: number, d: Pick<DadosImportacao, 'linhasImportadas' | 'relatorio'>): Promise<void> {
    await this.cx.execute(
      `UPDATE importacao SET linhas_importadas = :importadas, relatorio = :relatorio
        WHERE id = :id AND usuario_id = :usuarioId`,
      { importadas: d.linhasImportadas, relatorio: clob(d.relatorio), id, usuarioId: this.usuarioId },
    );
  }
}
