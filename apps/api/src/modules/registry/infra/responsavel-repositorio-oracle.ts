import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/oracle/erros-oracle';
import { falha, ok, type Result } from '../../../shared-kernel';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { RepositorioResponsaveis } from '../domain/repositorios';
import type { DadosResponsavel, Responsavel } from '../domain/responsavel';

const COLUNAS = 'id, nome, titular, ativo';

type Linha = { ID: number; NOME: string; TITULAR: number; ATIVO: number };

const paraResponsavel = (l: Linha): Responsavel => ({
  id: l.ID,
  nome: l.NOME,
  titular: l.TITULAR === 1,
  ativo: l.ATIVO === 1,
});

export class ResponsavelRepositorioOracle implements RepositorioResponsaveis {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<Responsavel[]> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM responsavel
       WHERE usuario_id = :usuarioId AND (:incluir = 1 OR ativo = 1)
       ORDER BY titular DESC, UPPER(nome), id`,
      { usuarioId: this.usuarioId, incluir: o.incluirInativos ? 1 : 0 },
    );
    return (r.rows ?? []).map(paraResponsavel);
  }

  async buscar(id: number): Promise<Responsavel | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM responsavel WHERE id = :id AND usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraResponsavel(l) : null;
  }

  async titular(): Promise<Responsavel | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM responsavel WHERE usuario_id = :usuarioId AND titular = 1`,
      { usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraResponsavel(l) : null;
  }

  async criar(d: DadosResponsavel): Promise<Result<number>> {
    try {
      const r = await this.cx.execute(
        `INSERT INTO responsavel (usuario_id, nome, titular)
         VALUES (:usuarioId, :nome, :titular)
         RETURNING id INTO :id`,
        {
          usuarioId: this.usuarioId,
          nome: d.nome,
          titular: d.titular ? 1 : 0,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return ok((r.outBinds as { id: number[] }).id[0] as number);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosResponsavel): Promise<Result<void>> {
    try {
      await this.cx.execute(
        `UPDATE responsavel SET nome = :nome, titular = :titular
         WHERE id = :id AND usuario_id = :usuarioId`,
        { nome: d.nome, titular: d.titular ? 1 : 0, id, usuarioId: this.usuarioId },
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await this.cx.execute(
      'UPDATE responsavel SET ativo = :ativo WHERE id = :id AND usuario_id = :usuarioId',
      {
        ativo: ativo ? 1 : 0,
        id,
        usuarioId: this.usuarioId,
      },
    );
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await this.cx.execute('DELETE FROM responsavel WHERE id = :id AND usuario_id = :usuarioId', {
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
