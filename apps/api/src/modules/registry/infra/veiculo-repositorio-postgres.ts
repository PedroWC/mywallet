import type { Conexao } from '../../../infra/postgres/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar } from '../../../infra/postgres/linhas';
import { falha, ok, type Result } from '../../../shared-kernel';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { RepositorioVeiculos } from '../domain/repositorios';
import type { Combustivel, DadosVeiculo, Veiculo } from '../domain/veiculo';

const COLUNAS = 'id, nome, combustivel_padrao, ativo';

type Linha = { id: number; nome: string; combustivel_padrao: Combustivel; ativo: boolean };

const paraVeiculo = (l: Linha): Veiculo => ({
  id: l.id,
  nome: l.nome,
  combustivelPadrao: l.combustivel_padrao,
  ativo: l.ativo,
});

export class VeiculoRepositorioPostgres implements RepositorioVeiculos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<Veiculo[]> {
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM veiculo
       WHERE usuario_id = $1 AND ($2 OR ativo)
       ORDER BY upper(nome), id`,
      [this.usuarioId, o.incluirInativos],
    );
    return r.map(paraVeiculo);
  }

  async buscar(id: number): Promise<Veiculo | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM veiculo WHERE id = $1 AND usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraVeiculo(l) : null;
  }

  async criar(d: DadosVeiculo): Promise<Result<number>> {
    try {
      const [l] = await comPontoDeSalvamento(this.cx, () =>
        consultar<{ id: number }>(
          this.cx,
          'INSERT INTO veiculo (usuario_id, nome, combustivel_padrao) VALUES ($1, $2, $3) RETURNING id',
          [this.usuarioId, d.nome, d.combustivelPadrao],
        ),
      );
      return ok((l as { id: number }).id);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosVeiculo): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(
          this.cx,
          'UPDATE veiculo SET nome = $1, combustivel_padrao = $2 WHERE id = $3 AND usuario_id = $4',
          [d.nome, d.combustivelPadrao, id, this.usuarioId],
        ),
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await executar(this.cx, 'UPDATE veiculo SET ativo = $1 WHERE id = $2 AND usuario_id = $3', [
      ativo,
      id,
      this.usuarioId,
    ]);
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(this.cx, 'DELETE FROM veiculo WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]),
      );
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(cadastroEmUso());
      throw e;
    }
  }
}
