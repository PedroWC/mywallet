import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/oracle/erros-oracle';
import { falha, ok, type Result } from '../../../shared-kernel';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { DadosMeio, Emissor, MeioPagamento, TipoMeio } from '../domain/meio-pagamento';
import type { RepositorioMeios } from '../domain/repositorios';

const COLUNAS = 'id, nome, tipo, dia_fechamento, dia_vencimento, emissor, ativo';

type Linha = {
  ID: number;
  NOME: string;
  TIPO: TipoMeio;
  DIA_FECHAMENTO: number | null;
  DIA_VENCIMENTO: number | null;
  EMISSOR: Emissor | null;
  ATIVO: number;
};

const paraMeio = (l: Linha): MeioPagamento => ({
  id: l.ID,
  nome: l.NOME,
  tipo: l.TIPO,
  diaFechamento: l.DIA_FECHAMENTO,
  diaVencimento: l.DIA_VENCIMENTO,
  emissor: l.EMISSOR,
  ativo: l.ATIVO === 1,
});

export class MeioRepositorioOracle implements RepositorioMeios {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<MeioPagamento[]> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM meio_pagamento
       WHERE usuario_id = :usuarioId AND (:incluir = 1 OR ativo = 1)
       ORDER BY UPPER(nome), id`,
      { usuarioId: this.usuarioId, incluir: o.incluirInativos ? 1 : 0 },
    );
    return (r.rows ?? []).map(paraMeio);
  }

  async buscar(id: number): Promise<MeioPagamento | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM meio_pagamento WHERE id = :id AND usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraMeio(l) : null;
  }

  async criar(d: DadosMeio): Promise<Result<number>> {
    try {
      const r = await this.cx.execute(
        `INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento, emissor)
         VALUES (:usuarioId, :nome, :tipo, :diaFechamento, :diaVencimento, :emissor)
         RETURNING id INTO :id`,
        {
          usuarioId: this.usuarioId,
          nome: d.nome,
          tipo: d.tipo,
          diaFechamento: d.diaFechamento,
          diaVencimento: d.diaVencimento,
          emissor: d.emissor,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return ok((r.outBinds as { id: number[] }).id[0] as number);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosMeio): Promise<Result<void>> {
    try {
      await this.cx.execute(
        `UPDATE meio_pagamento
         SET nome = :nome, tipo = :tipo, dia_fechamento = :diaFechamento,
             dia_vencimento = :diaVencimento, emissor = :emissor
         WHERE id = :id AND usuario_id = :usuarioId`,
        {
          nome: d.nome,
          tipo: d.tipo,
          diaFechamento: d.diaFechamento,
          diaVencimento: d.diaVencimento,
          emissor: d.emissor,
          id,
          usuarioId: this.usuarioId,
        },
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await this.cx.execute(
      'UPDATE meio_pagamento SET ativo = :ativo WHERE id = :id AND usuario_id = :usuarioId',
      {
        ativo: ativo ? 1 : 0,
        id,
        usuarioId: this.usuarioId,
      },
    );
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await this.cx.execute('DELETE FROM meio_pagamento WHERE id = :id AND usuario_id = :usuarioId', {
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
