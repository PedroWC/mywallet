import type { Conexao } from '../../../infra/postgres/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar } from '../../../infra/postgres/linhas';
import { falha, ok, type Result } from '../../../shared-kernel';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { RepositorioResponsaveis } from '../domain/repositorios';
import type { DadosResponsavel, Responsavel } from '../domain/responsavel';

const COLUNAS = 'id, nome, titular, ativo';

type Linha = { id: number; nome: string; titular: boolean; ativo: boolean };

const paraResponsavel = (l: Linha): Responsavel => ({
  id: l.id,
  nome: l.nome,
  titular: l.titular,
  ativo: l.ativo,
});

export class ResponsavelRepositorioPostgres implements RepositorioResponsaveis {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<Responsavel[]> {
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM responsavel
       WHERE usuario_id = $1 AND ($2 OR ativo)
       ORDER BY titular DESC, upper(nome), id`,
      [this.usuarioId, o.incluirInativos],
    );
    return r.map(paraResponsavel);
  }

  async buscar(id: number): Promise<Responsavel | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM responsavel WHERE id = $1 AND usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraResponsavel(l) : null;
  }

  async titular(): Promise<Responsavel | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM responsavel WHERE usuario_id = $1 AND titular`,
      [this.usuarioId],
    );
    return l ? paraResponsavel(l) : null;
  }

  async criar(d: DadosResponsavel): Promise<Result<number>> {
    try {
      const [l] = await comPontoDeSalvamento(this.cx, () =>
        consultar<{ id: number }>(
          this.cx,
          'INSERT INTO responsavel (usuario_id, nome, titular) VALUES ($1, $2, $3) RETURNING id',
          [this.usuarioId, d.nome, d.titular],
        ),
      );
      return ok((l as { id: number }).id);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosResponsavel): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(
          this.cx,
          'UPDATE responsavel SET nome = $1, titular = $2 WHERE id = $3 AND usuario_id = $4',
          [d.nome, d.titular, id, this.usuarioId],
        ),
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await executar(this.cx, 'UPDATE responsavel SET ativo = $1 WHERE id = $2 AND usuario_id = $3', [
      ativo,
      id,
      this.usuarioId,
    ]);
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(this.cx, 'DELETE FROM responsavel WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]),
      );
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(cadastroEmUso());
      throw e;
    }
  }
}
