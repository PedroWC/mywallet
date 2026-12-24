import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { ConfiguracaoDeCobranca, Cupom } from '../domain/cobranca';
import type { RepositorioConfiguracaoDeCobranca, RepositorioCupons } from '../domain/repositorios';

export class ConfiguracaoDeCobrancaPostgres implements RepositorioConfiguracaoDeCobranca {
  constructor(private readonly cx: Conexao) {}

  ler(): Promise<ConfiguracaoDeCobranca> {
    return this.selecionar('');
  }

  travar(): Promise<ConfiguracaoDeCobranca> {
    return this.selecionar('FOR UPDATE');
  }

  async gravar(
    d: Omit<ConfiguracaoDeCobranca, 'atualizadoEm'> & { atualizadoPor: number | null },
    agora: Date,
  ): Promise<void> {
    await executar(
      this.cx,
      `UPDATE configuracao_cobranca
          SET venda_ativa = $1, dias_teste = $2, plano_teste_id = $3, dias_carencia = $4, atualizado_por = $5,
              atualizado_em = $6`,
      [d.vendaAtiva, d.diasTeste, d.planoTesteId, d.diasCarencia, d.atualizadoPor, agora],
    );
  }

  private async selecionar(trava: '' | 'FOR UPDATE'): Promise<ConfiguracaoDeCobranca> {
    const [l] = await consultar<{
      venda_ativa: boolean;
      dias_teste: number;
      plano_teste_id: number | null;
      dias_carencia: number;
      atualizado_em: Date;
    }>(
      this.cx,
      `SELECT venda_ativa, dias_teste, plano_teste_id, dias_carencia, atualizado_em
         FROM configuracao_cobranca ${trava}`,
    );
    if (!l) throw new Error('configuracao_cobranca sem a linha única da migração 013');
    return {
      vendaAtiva: l.venda_ativa,
      diasTeste: l.dias_teste,
      planoTesteId: l.plano_teste_id,
      diasCarencia: l.dias_carencia,
      atualizadoEm: l.atualizado_em,
    };
  }
}

type LinhaCupom = {
  id: number;
  codigo: string;
  dias: number;
  valido_ate: Date | null;
  max_usos: number | null;
  usos: number;
  ativo: boolean;
  criado_em: Date;
};
const COLUNAS_CUPOM = 'id, codigo, dias, valido_ate, max_usos, usos, ativo, criado_em';

const paraCupom = (l: LinhaCupom): Cupom => ({
  id: l.id,
  codigo: l.codigo,
  dias: l.dias,
  validoAte: l.valido_ate,
  maxUsos: l.max_usos,
  usos: l.usos,
  ativo: l.ativo,
  criadoEm: l.criado_em,
});

export class CupomRepositorioPostgres implements RepositorioCupons {
  constructor(private readonly cx: Conexao) {}

  async listar(): Promise<Cupom[]> {
    const linhas = await consultar<LinhaCupom>(
      this.cx,
      `SELECT ${COLUNAS_CUPOM} FROM cupom ORDER BY id DESC`,
    );
    return linhas.map(paraCupom);
  }

  async criar(
    d: Pick<Cupom, 'codigo' | 'dias' | 'validoAte' | 'maxUsos'>,
    agora: Date,
  ): Promise<Cupom | null> {
    const [l] = await consultar<LinhaCupom>(
      this.cx,
      `INSERT INTO cupom (codigo, dias, valido_ate, max_usos, criado_em) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (codigo) DO NOTHING RETURNING ${COLUNAS_CUPOM}`,
      [d.codigo, d.dias, d.validoAte, d.maxUsos, agora],
    );
    return l ? paraCupom(l) : null;
  }

  async alterarAtivo(id: number, ativo: boolean): Promise<Cupom | null> {
    const [l] = await consultar<LinhaCupom>(
      this.cx,
      `UPDATE cupom SET ativo = $2 WHERE id = $1 RETURNING ${COLUNAS_CUPOM}`,
      [id, ativo],
    );
    return l ? paraCupom(l) : null;
  }

  async travarPorCodigo(codigo: string): Promise<Cupom | null> {
    const [l] = await consultar<LinhaCupom>(
      this.cx,
      `SELECT ${COLUNAS_CUPOM} FROM cupom WHERE codigo = $1 FOR UPDATE`,
      [codigo],
    );
    return l ? paraCupom(l) : null;
  }

  async usar(cupomId: number, usuarioId: number, agora: Date): Promise<boolean> {
    const inserido = await executar(
      this.cx,
      `INSERT INTO cupom_uso (usuario_id, cupom_id, usado_em) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id) DO NOTHING`,
      [usuarioId, cupomId, agora],
    );
    if (inserido === 0) return false;
    await executar(this.cx, 'UPDATE cupom SET usos = usos + 1 WHERE id = $1', [cupomId]);
    return true;
  }
}
