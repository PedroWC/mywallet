import type { Conexao } from '../../../infra/postgres/conexao';
import { ehViolacaoDoIndice } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar, type Parametro } from '../../../infra/postgres/linhas';
import { falha, ok, type Result } from '../../../shared-kernel';
import { emailJaCadastrado } from '../domain/erros';
import type { AjusteDeLimitesToken, RepositorioUsuarios } from '../domain/repositorios';
import type { Papel, StatusUsuario, Usuario } from '../domain/usuario';

const COLUNAS = `id, email, nome, senha_hash, papel, status, falhas_login,
  bloqueado_ate, ultimo_login_em, email_verificado_em, criado_em`;

type Linha = {
  id: number;
  email: string;
  nome: string;
  senha_hash: string;
  papel: Papel;
  status: StatusUsuario;
  falhas_login: number;
  bloqueado_ate: Date | null;
  ultimo_login_em: Date | null;
  email_verificado_em: Date | null;
  criado_em: Date;
};

function paraUsuario(l: Linha): Usuario {
  return {
    id: l.id,
    email: l.email,
    nome: l.nome,
    senhaHash: l.senha_hash,
    papel: l.papel,
    status: l.status,
    falhasLogin: l.falhas_login,
    bloqueadoAte: l.bloqueado_ate,
    ultimoLoginEm: l.ultimo_login_em,
    emailVerificadoEm: l.email_verificado_em,
    criadoEm: l.criado_em,
  };
}

export class UsuarioRepositorioPostgres implements RepositorioUsuarios {
  constructor(private readonly cx: Conexao) {}

  private async um(sql: string, params: Parametro[]): Promise<Usuario | null> {
    const [linha] = await consultar<Linha>(this.cx, sql, params);
    return linha ? paraUsuario(linha) : null;
  }

  buscarPorEmail(email: string): Promise<Usuario | null> {
    return this.um(`SELECT ${COLUNAS} FROM usuario WHERE email = $1`, [email]);
  }

  buscarPorId(id: number): Promise<Usuario | null> {
    return this.um(`SELECT ${COLUNAS} FROM usuario WHERE id = $1`, [id]);
  }

  buscarPorIdParaAtualizar(id: number): Promise<Usuario | null> {
    return this.um(`SELECT ${COLUNAS} FROM usuario WHERE id = $1 FOR UPDATE`, [id]);
  }

  async existeEmail(email: string): Promise<boolean> {
    return (await consultar(this.cx, 'SELECT 1 FROM usuario WHERE email = $1', [email])).length > 0;
  }

  async existeAdmin(): Promise<boolean> {
    const r = await consultar(this.cx, "SELECT 1 FROM usuario WHERE papel = 'ADMIN' LIMIT 1");
    return r.length > 0;
  }

  async travarAdminsAtivos(): Promise<number[]> {
    const r = await consultar<{ id: number }>(
      this.cx,
      "SELECT id FROM usuario WHERE papel = 'ADMIN' AND status = 'ATIVO' ORDER BY id FOR UPDATE",
    );
    return r.map((l) => l.id);
  }

  async criar(d: { email: string; nome: string; senhaHash: string; papel: Papel }): Promise<Result<number>> {
    let id: number;
    try {
      const [linha] = await comPontoDeSalvamento(this.cx, () =>
        consultar<{ id: number }>(
          this.cx,
          // Convite ou operador: o e-mail já foi provado pelo link (E1). O cadastro público grava nulo.
          `INSERT INTO usuario (email, nome, senha_hash, papel, email_verificado_em)
           VALUES ($1, $2, $3, $4, now())
           RETURNING id`,
          [d.email.toLowerCase(), d.nome, d.senhaHash, d.papel],
        ),
      );
      id = (linha as { id: number }).id;
    } catch (erro) {
      if (ehViolacaoDoIndice(erro, 'uq_usuario_email')) return falha(emailJaCadastrado());
      throw erro;
    }
    await executar(this.cx, 'INSERT INTO parametro_usuario (usuario_id, modo_orcamento) VALUES ($1, false)', [
      id,
    ]);
    // RN-PLA-01: toda conta nasce com exatamente uma assinatura, no plano padrão.
    await executar(
      this.cx,
      `INSERT INTO assinatura (usuario_id, plano_id, status)
       SELECT $1, id, 'ATIVA' FROM plano WHERE padrao`,
      [id],
    );
    return ok(id);
  }

  async registrarFalhaLogin(id: number, falhas: number, bloqueadoAte: Date | null): Promise<void> {
    await executar(this.cx, 'UPDATE usuario SET falhas_login = $1, bloqueado_ate = $2 WHERE id = $3', [
      falhas,
      bloqueadoAte,
      id,
    ]);
  }

  async registrarLoginOk(id: number, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `UPDATE usuario SET falhas_login = 0, bloqueado_ate = NULL, ultimo_login_em = $1
       WHERE id = $2`,
      [agora, id],
    );
  }

  async registrarAcesso(id: number, agora: Date): Promise<void> {
    await executar(this.cx, 'UPDATE usuario SET ultimo_login_em = $1 WHERE id = $2', [agora, id]);
  }

  async atualizarSenha(id: number, senhaHash: string, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `UPDATE usuario SET senha_hash = $1, falhas_login = 0, bloqueado_ate = NULL,
         atualizado_em = $2 WHERE id = $3`,
      [senhaHash, agora, id],
    );
  }

  async invalidarAccessTokens(id: number, corte: Date): Promise<void> {
    await executar(
      this.cx,
      `UPDATE usuario SET tokens_validos_apos = GREATEST(COALESCE(tokens_validos_apos, $1), $1) WHERE id = $2`,
      [corte, id],
    );
  }

  async atualizarStatus(id: number, status: StatusUsuario, agora: Date): Promise<void> {
    await executar(this.cx, 'UPDATE usuario SET status = $1, atualizado_em = $2 WHERE id = $3', [
      status,
      agora,
      id,
    ]);
  }

  async atualizarPapel(id: number, papel: Papel, agora: Date): Promise<void> {
    await executar(this.cx, 'UPDATE usuario SET papel = $1, atualizado_em = $2 WHERE id = $3', [
      papel,
      agora,
      id,
    ]);
  }

  async lerLimitesToken(id: number): Promise<AjusteDeLimitesToken> {
    const r = await consultar<{ limite_token_minuto: number | null; limite_token_dia: number | null }>(
      this.cx,
      'SELECT limite_token_minuto, limite_token_dia FROM usuario WHERE id = $1',
      [id],
    );
    return { porMinuto: r[0]?.limite_token_minuto ?? null, porDia: r[0]?.limite_token_dia ?? null };
  }

  async listarAjustesDeLimitesToken(): Promise<Map<number, AjusteDeLimitesToken>> {
    const r = await consultar<{
      id: number;
      limite_token_minuto: number | null;
      limite_token_dia: number | null;
    }>(this.cx, 'SELECT id, limite_token_minuto, limite_token_dia FROM usuario');
    return new Map(
      r.map((l) => [l.id, { porMinuto: l.limite_token_minuto, porDia: l.limite_token_dia }] as const),
    );
  }

  async atualizarLimitesToken(id: number, ajuste: AjusteDeLimitesToken, agora: Date): Promise<void> {
    await executar(
      this.cx,
      'UPDATE usuario SET limite_token_minuto = $1, limite_token_dia = $2, atualizado_em = $3 WHERE id = $4',
      [ajuste.porMinuto, ajuste.porDia, agora, id],
    );
  }

  async listar(): Promise<Usuario[]> {
    const r = await consultar<Linha>(this.cx, `SELECT ${COLUNAS} FROM usuario ORDER BY nome, id`);
    return r.map(paraUsuario);
  }

  async excluir(id: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM usuario WHERE id = $1', [id]);
  }
}
