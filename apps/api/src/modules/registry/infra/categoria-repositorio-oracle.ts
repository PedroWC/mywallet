import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/oracle/erros-oracle';
import { falha, ok, type Result } from '../../../shared-kernel';
import type { Categoria, DadosCategoria, GrupoOrcamento } from '../domain/categoria';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { RepositorioCategorias } from '../domain/repositorios';

const COLUNAS = 'id, nome, grupo_orcamento, ativa';

type Linha = { ID: number; NOME: string; GRUPO_ORCAMENTO: GrupoOrcamento | null; ATIVA: number };

const paraCategoria = (l: Linha): Categoria => ({
  id: l.ID,
  nome: l.NOME,
  grupoOrcamento: l.GRUPO_ORCAMENTO,
  ativo: l.ATIVA === 1,
});

export class CategoriaRepositorioOracle implements RepositorioCategorias {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<Categoria[]> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM categoria
       WHERE usuario_id = :usuarioId AND (:incluir = 1 OR ativa = 1)
       ORDER BY UPPER(nome), id`,
      { usuarioId: this.usuarioId, incluir: o.incluirInativos ? 1 : 0 },
    );
    return (r.rows ?? []).map(paraCategoria);
  }

  async buscar(id: number): Promise<Categoria | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM categoria WHERE id = :id AND usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraCategoria(l) : null;
  }

  async criar(d: DadosCategoria): Promise<Result<number>> {
    try {
      const r = await this.cx.execute(
        `INSERT INTO categoria (usuario_id, nome, grupo_orcamento)
         VALUES (:usuarioId, :nome, :grupo)
         RETURNING id INTO :id`,
        {
          usuarioId: this.usuarioId,
          nome: d.nome,
          grupo: d.grupoOrcamento,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return ok((r.outBinds as { id: number[] }).id[0] as number);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosCategoria): Promise<Result<void>> {
    try {
      await this.cx.execute(
        `UPDATE categoria SET nome = :nome, grupo_orcamento = :grupo
         WHERE id = :id AND usuario_id = :usuarioId`,
        { nome: d.nome, grupo: d.grupoOrcamento, id, usuarioId: this.usuarioId },
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await this.cx.execute('UPDATE categoria SET ativa = :ativo WHERE id = :id AND usuario_id = :usuarioId', {
      ativo: ativo ? 1 : 0,
      id,
      usuarioId: this.usuarioId,
    });
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await this.cx.execute('DELETE FROM categoria WHERE id = :id AND usuario_id = :usuarioId', {
        id,
        usuarioId: this.usuarioId,
      });
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(cadastroEmUso());
      throw e;
    }
  }
}
