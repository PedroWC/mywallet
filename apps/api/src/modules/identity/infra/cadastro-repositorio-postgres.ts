import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type {
  AceiteDeTermo,
  CadastroPendente,
  ConfiguracaoCadastro,
  EntradaNaLista,
  ModoCadastro,
  TipoDeTermo,
} from '../domain/cadastro';
import type { RepositorioAceites, RepositorioCadastro } from '../domain/repositorios';

type LinhaDaLista = { id: number; email: string; criado_em: Date; liberado_em: Date | null };

const paraEntrada = (l: LinhaDaLista): EntradaNaLista => ({
  id: l.id,
  email: l.email,
  criadoEm: l.criado_em,
  liberadoEm: l.liberado_em,
});

export class CadastroRepositorioPostgres implements RepositorioCadastro {
  constructor(private readonly cx: Conexao) {}

  private async configuracao(sufixo: '' | ' FOR UPDATE'): Promise<ConfiguracaoCadastro> {
    const [l] = await consultar<{ modo: ModoCadastro; limite_usuarios: number | null; atualizado_em: Date }>(
      this.cx,
      `SELECT modo, limite_usuarios, atualizado_em FROM configuracao_cadastro WHERE id = 1${sufixo}`,
    );
    if (!l) throw new Error('configuracao_cadastro sem a linha única');
    return { modo: l.modo, limiteUsuarios: l.limite_usuarios, atualizadoEm: l.atualizado_em };
  }

  lerConfiguracao(): Promise<ConfiguracaoCadastro> {
    return this.configuracao('');
  }

  travarConfiguracao(): Promise<ConfiguracaoCadastro> {
    return this.configuracao(' FOR UPDATE');
  }

  async atualizarConfiguracao(
    d: { modo: ModoCadastro; limiteUsuarios: number | null; atualizadoPor: number | null },
    agora: Date,
  ): Promise<void> {
    await executar(
      this.cx,
      `UPDATE configuracao_cadastro
          SET modo = $1, limite_usuarios = $2, atualizado_por = $3, atualizado_em = $4 WHERE id = 1`,
      [d.modo, d.limiteUsuarios, d.atualizadoPor, agora],
    );
  }

  async contarContas(): Promise<number> {
    const [l] = await consultar<{ n: number }>(this.cx, 'SELECT count(*)::int AS n FROM usuario');
    return l?.n ?? 0;
  }

  async contarAguardando(): Promise<number> {
    const [l] = await consultar<{ n: number }>(
      this.cx,
      'SELECT count(*)::int AS n FROM lista_de_espera WHERE liberado_em IS NULL',
    );
    return l?.n ?? 0;
  }

  async entrarNaLista(email: string, versaoAceita: string, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO lista_de_espera (email, aceite_versao, criado_em) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING`,
      [email.toLowerCase(), versaoAceita, agora],
    );
  }

  async listarEspera(limite: number): Promise<EntradaNaLista[]> {
    const linhas = await consultar<LinhaDaLista>(
      this.cx,
      `SELECT id, email, criado_em, liberado_em FROM lista_de_espera
        WHERE liberado_em IS NULL ORDER BY criado_em, id LIMIT $1`,
      [limite],
    );
    return linhas.map(paraEntrada);
  }

  async travarAguardando(ids: readonly number[]): Promise<EntradaNaLista[]> {
    const linhas = await consultar<LinhaDaLista>(
      this.cx,
      `SELECT id, email, criado_em, liberado_em FROM lista_de_espera
        WHERE id = ANY($1::int[]) AND liberado_em IS NULL ORDER BY criado_em, id FOR UPDATE`,
      [[...ids]],
    );
    return linhas.map(paraEntrada);
  }

  async marcarLiberados(ids: readonly number[], agora: Date): Promise<void> {
    await executar(this.cx, 'UPDATE lista_de_espera SET liberado_em = $2 WHERE id = ANY($1::int[])', [
      [...ids],
      agora,
    ]);
  }

  async criarPendente(d: Omit<CadastroPendente, 'id' | 'usadoEm'> & { tokenHash: string }): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO cadastro_pendente (email, token_hash, versao_termos, versao_privacidade, expira_em, criado_em)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [d.email, d.tokenHash, d.versoes.TERMOS, d.versoes.PRIVACIDADE, d.expiraEm, d.criadoEm],
    );
  }

  async buscarPendente(tokenHash: string): Promise<CadastroPendente | null> {
    const [l] = await consultar<{
      id: number;
      email: string;
      versao_termos: string;
      versao_privacidade: string;
      criado_em: Date;
      expira_em: Date;
      usado_em: Date | null;
    }>(
      this.cx,
      `SELECT id, email, versao_termos, versao_privacidade, criado_em, expira_em, usado_em
         FROM cadastro_pendente WHERE token_hash = $1`,
      [tokenHash],
    );
    return l
      ? {
          id: l.id,
          email: l.email,
          versoes: { TERMOS: l.versao_termos, PRIVACIDADE: l.versao_privacidade },
          criadoEm: l.criado_em,
          expiraEm: l.expira_em,
          usadoEm: l.usado_em,
        }
      : null;
  }

  async consumirPendente(id: number, agora: Date): Promise<boolean> {
    const n = await executar(
      this.cx,
      'UPDATE cadastro_pendente SET usado_em = $2 WHERE id = $1 AND usado_em IS NULL',
      [id, agora],
    );
    return n === 1;
  }

  async excluirDoEmail(email: string): Promise<void> {
    await executar(this.cx, 'DELETE FROM lista_de_espera WHERE email = $1', [email.toLowerCase()]);
    await executar(this.cx, 'DELETE FROM cadastro_pendente WHERE email = $1', [email.toLowerCase()]);
  }
}

export class AceitesRepositorioPostgres implements RepositorioAceites {
  constructor(private readonly cx: Conexao) {}

  async registrar(usuarioId: number, versoes: Record<TipoDeTermo, string>, agora: Date): Promise<number> {
    return executar(
      this.cx,
      `INSERT INTO aceite_termos (usuario_id, tipo, versao, aceito_em)
       VALUES ($1, 'TERMOS', $2, $4), ($1, 'PRIVACIDADE', $3, $4)
       ON CONFLICT (usuario_id, tipo, versao) DO NOTHING`,
      [usuarioId, versoes.TERMOS, versoes.PRIVACIDADE, agora],
    );
  }

  async aceitou(usuarioId: number, versoes: Record<TipoDeTermo, string>): Promise<boolean> {
    const [l] = await consultar<{ n: number }>(
      this.cx,
      `SELECT count(*)::int AS n FROM aceite_termos WHERE usuario_id = $1
          AND ((tipo = 'TERMOS' AND versao = $2) OR (tipo = 'PRIVACIDADE' AND versao = $3))`,
      [usuarioId, versoes.TERMOS, versoes.PRIVACIDADE],
    );
    return l?.n === 2;
  }

  async listarDoUsuario(usuarioId: number): Promise<AceiteDeTermo[]> {
    const linhas = await consultar<{ tipo: TipoDeTermo; versao: string; aceito_em: Date }>(
      this.cx,
      'SELECT tipo, versao, aceito_em FROM aceite_termos WHERE usuario_id = $1 ORDER BY aceito_em, tipo',
      [usuarioId],
    );
    return linhas.map((l) => ({ tipo: l.tipo, versao: l.versao, aceitoEm: l.aceito_em }));
  }
}
