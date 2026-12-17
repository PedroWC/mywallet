import type { Conexao } from '../../../infra/postgres/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar } from '../../../infra/postgres/linhas';
import { falha, ok, type Result } from '../../../shared-kernel';
import type { Categoria, DadosCategoria, GrupoOrcamento } from '../domain/categoria';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { RepositorioCategorias } from '../domain/repositorios';

const COLUNAS = 'id, nome, grupo_orcamento, ativa';

type Linha = { id: number; nome: string; grupo_orcamento: GrupoOrcamento | null; ativa: boolean };

const paraCategoria = (l: Linha): Categoria => ({
  id: l.id,
  nome: l.nome,
  grupoOrcamento: l.grupo_orcamento,
  ativo: l.ativa,
});

export class CategoriaRepositorioPostgres implements RepositorioCategorias {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<Categoria[]> {
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM categoria
       WHERE usuario_id = $1 AND ($2 OR ativa)
       ORDER BY upper(nome), id`,
      [this.usuarioId, o.incluirInativos],
    );
    return r.map(paraCategoria);
  }

  async buscar(id: number): Promise<Categoria | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM categoria WHERE id = $1 AND usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraCategoria(l) : null;
  }

  async criar(d: DadosCategoria): Promise<Result<number>> {
    try {
      const [l] = await comPontoDeSalvamento(this.cx, () =>
        consultar<{ id: number }>(
          this.cx,
          `INSERT INTO categoria (usuario_id, nome, grupo_orcamento)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [this.usuarioId, d.nome, d.grupoOrcamento],
        ),
      );
      return ok((l as { id: number }).id);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosCategoria): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(
          this.cx,
          'UPDATE categoria SET nome = $1, grupo_orcamento = $2 WHERE id = $3 AND usuario_id = $4',
          [d.nome, d.grupoOrcamento, id, this.usuarioId],
        ),
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await executar(this.cx, 'UPDATE categoria SET ativa = $1 WHERE id = $2 AND usuario_id = $3', [
      ativo,
      id,
      this.usuarioId,
    ]);
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(this.cx, 'DELETE FROM categoria WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]),
      );
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(cadastroEmUso());
      throw e;
    }
  }
}
