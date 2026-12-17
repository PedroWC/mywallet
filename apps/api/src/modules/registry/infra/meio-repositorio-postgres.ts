import type { Conexao } from '../../../infra/postgres/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar } from '../../../infra/postgres/linhas';
import { falha, ok, type Result } from '../../../shared-kernel';
import { cadastroEmUso, nomeDuplicado } from '../domain/erros';
import type { DadosMeio, Emissor, MeioPagamento, TipoMeio } from '../domain/meio-pagamento';
import type { RepositorioMeios } from '../domain/repositorios';

const COLUNAS = 'id, nome, tipo, dia_fechamento, dia_vencimento, emissor, ativo';

type Linha = {
  id: number;
  nome: string;
  tipo: TipoMeio;
  dia_fechamento: number | null;
  dia_vencimento: number | null;
  emissor: Emissor | null;
  ativo: boolean;
};

const paraMeio = (l: Linha): MeioPagamento => ({
  id: l.id,
  nome: l.nome,
  tipo: l.tipo,
  diaFechamento: l.dia_fechamento,
  diaVencimento: l.dia_vencimento,
  emissor: l.emissor,
  ativo: l.ativo,
});

export class MeioRepositorioPostgres implements RepositorioMeios {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(o: { incluirInativos: boolean }): Promise<MeioPagamento[]> {
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM meio_pagamento
       WHERE usuario_id = $1 AND ($2 OR ativo)
       ORDER BY upper(nome), id`,
      [this.usuarioId, o.incluirInativos],
    );
    return r.map(paraMeio);
  }

  async buscar(id: number): Promise<MeioPagamento | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM meio_pagamento WHERE id = $1 AND usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraMeio(l) : null;
  }

  async criar(d: DadosMeio): Promise<Result<number>> {
    try {
      const [l] = await comPontoDeSalvamento(this.cx, () =>
        consultar<{ id: number }>(
          this.cx,
          `INSERT INTO meio_pagamento (usuario_id, nome, tipo, dia_fechamento, dia_vencimento, emissor)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [this.usuarioId, d.nome, d.tipo, d.diaFechamento, d.diaVencimento, d.emissor],
        ),
      );
      return ok((l as { id: number }).id);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async atualizar(id: number, d: DadosMeio): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(
          this.cx,
          `UPDATE meio_pagamento
           SET nome = $1, tipo = $2, dia_fechamento = $3, dia_vencimento = $4, emissor = $5
           WHERE id = $6 AND usuario_id = $7`,
          [d.nome, d.tipo, d.diaFechamento, d.diaVencimento, d.emissor, id, this.usuarioId],
        ),
      );
      return ok(undefined);
    } catch (e) {
      if (ehViolacaoUnica(e)) return falha(nomeDuplicado());
      throw e;
    }
  }

  async definirAtivo(id: number, ativo: boolean): Promise<void> {
    await executar(this.cx, 'UPDATE meio_pagamento SET ativo = $1 WHERE id = $2 AND usuario_id = $3', [
      ativo,
      id,
      this.usuarioId,
    ]);
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(this.cx, 'DELETE FROM meio_pagamento WHERE id = $1 AND usuario_id = $2', [
          id,
          this.usuarioId,
        ]),
      );
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(cadastroEmUso());
      throw e;
    }
  }
}
