import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { DadosImportacao, RepositorioImportacoes } from '../domain';

export class ImportacaoRepositorioPostgres implements RepositorioImportacoes {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async registrar(d: DadosImportacao): Promise<number> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `INSERT INTO importacao (usuario_id, tipo, arquivo_nome, hash_arquivo, status, linhas_lidas,
         linhas_importadas, linhas_ignoradas, mapeamento, relatorio)
       VALUES ($1, 'XLSX', $2, $3, 'CONCLUIDA', $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        this.usuarioId,
        d.arquivoNome,
        d.hashArquivo,
        d.linhasLidas,
        d.linhasImportadas,
        d.linhasIgnoradas,
        d.mapeamento,
        d.relatorio,
      ],
    );
    return (l as { id: number }).id;
  }

  async concluir(id: number, d: Pick<DadosImportacao, 'linhasImportadas' | 'relatorio'>): Promise<void> {
    await executar(
      this.cx,
      'UPDATE importacao SET linhas_importadas = $1, relatorio = $2 WHERE id = $3 AND usuario_id = $4',
      [d.linhasImportadas, d.relatorio, id, this.usuarioId],
    );
  }
}
