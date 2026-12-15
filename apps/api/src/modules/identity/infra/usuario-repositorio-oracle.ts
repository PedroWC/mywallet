import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { falha, ok, type Result } from '../../../shared-kernel';
import { emailJaCadastrado } from '../domain/erros';
import type { RepositorioUsuarios } from '../domain/repositorios';
import type { Papel, StatusUsuario, Usuario } from '../domain/usuario';

const COLUNAS = `id, email, nome, senha_hash, papel, status, falhas_login,
  bloqueado_ate, ultimo_login_em, criado_em`;

type Linha = {
  ID: number;
  EMAIL: string;
  NOME: string;
  SENHA_HASH: string;
  PAPEL: Papel;
  STATUS: StatusUsuario;
  FALHAS_LOGIN: number;
  BLOQUEADO_ATE: Date | null;
  ULTIMO_LOGIN_EM: Date | null;
  CRIADO_EM: Date;
};

function paraUsuario(l: Linha): Usuario {
  return {
    id: l.ID,
    email: l.EMAIL,
    nome: l.NOME,
    senhaHash: l.SENHA_HASH,
    papel: l.PAPEL,
    status: l.STATUS,
    falhasLogin: l.FALHAS_LOGIN,
    bloqueadoAte: l.BLOQUEADO_ATE,
    ultimoLoginEm: l.ULTIMO_LOGIN_EM,
    criadoEm: l.CRIADO_EM,
  };
}

export class UsuarioRepositorioOracle implements RepositorioUsuarios {
  constructor(private readonly cx: Conexao) {}

  private async um(sql: string, binds: Record<string, unknown>): Promise<Usuario | null> {
    const r = await this.cx.execute<Linha>(sql, binds as oracledb.BindParameters);
    const linha = r.rows?.[0];
    return linha ? paraUsuario(linha) : null;
  }

  buscarPorEmail(email: string): Promise<Usuario | null> {
    return this.um(`SELECT ${COLUNAS} FROM usuario WHERE email = :email`, { email });
  }

  buscarPorId(id: number): Promise<Usuario | null> {
    return this.um(`SELECT ${COLUNAS} FROM usuario WHERE id = :id`, { id });
  }

  buscarPorIdParaAtualizar(id: number): Promise<Usuario | null> {
    return this.um(`SELECT ${COLUNAS} FROM usuario WHERE id = :id FOR UPDATE`, { id });
  }

  async existeEmail(email: string): Promise<boolean> {
    const r = await this.cx.execute('SELECT 1 FROM usuario WHERE email = :email', { email });
    return (r.rows?.length ?? 0) > 0;
  }

  async existeAdmin(): Promise<boolean> {
    const r = await this.cx.execute("SELECT 1 FROM usuario WHERE papel = 'ADMIN' FETCH FIRST 1 ROWS ONLY");
    return (r.rows?.length ?? 0) > 0;
  }

  async travarAdminsAtivos(): Promise<number[]> {
    const r = await this.cx.execute<{ ID: number }>(
      "SELECT id FROM usuario WHERE papel = 'ADMIN' AND status = 'ATIVO' ORDER BY id FOR UPDATE",
    );
    return (r.rows ?? []).map((l) => l.ID);
  }

  async criar(d: { email: string; nome: string; senhaHash: string; papel: Papel }): Promise<Result<number>> {
    let id: number;
    try {
      const r = await this.cx.execute<{ id: number[] }>(
        `INSERT INTO usuario (email, nome, senha_hash, papel)
         VALUES (:email, :nome, :senhaHash, :papel)
         RETURNING id INTO :id`,
        {
          email: d.email.toLowerCase(),
          nome: d.nome,
          senhaHash: d.senhaHash,
          papel: d.papel,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      const saida = r.outBinds as { id: number[] };
      id = saida.id[0] as number;
    } catch (erro) {
      const e = erro as { errorNum?: number; message?: string };
      if (e.errorNum === 1 && /UQ_USUARIO_EMAIL/i.test(e.message ?? '')) {
        return falha(emailJaCadastrado());
      }
      throw erro;
    }
    await this.cx.execute('INSERT INTO parametro_usuario (usuario_id, modo_orcamento) VALUES (:id, 0)', {
      id,
    });
    return ok(id);
  }

  async registrarFalhaLogin(id: number, falhas: number, bloqueadoAte: Date | null): Promise<void> {
    await this.cx.execute(
      'UPDATE usuario SET falhas_login = :falhas, bloqueado_ate = :bloqueadoAte WHERE id = :id',
      { falhas, bloqueadoAte, id },
    );
  }

  async registrarLoginOk(id: number, agora: Date): Promise<void> {
    await this.cx.execute(
      `UPDATE usuario SET falhas_login = 0, bloqueado_ate = NULL, ultimo_login_em = :agora
       WHERE id = :id`,
      { agora, id },
    );
  }

  async registrarAcesso(id: number, agora: Date): Promise<void> {
    await this.cx.execute('UPDATE usuario SET ultimo_login_em = :agora WHERE id = :id', { agora, id });
  }

  async atualizarSenha(id: number, senhaHash: string, agora: Date): Promise<void> {
    await this.cx.execute(
      `UPDATE usuario SET senha_hash = :senhaHash, falhas_login = 0, bloqueado_ate = NULL,
         atualizado_em = :agora WHERE id = :id`,
      { senhaHash, agora, id },
    );
  }

  async atualizarStatus(id: number, status: StatusUsuario, agora: Date): Promise<void> {
    await this.cx.execute('UPDATE usuario SET status = :status, atualizado_em = :agora WHERE id = :id', {
      status,
      agora,
      id,
    });
  }

  async atualizarPapel(id: number, papel: Papel, agora: Date): Promise<void> {
    await this.cx.execute('UPDATE usuario SET papel = :papel, atualizado_em = :agora WHERE id = :id', {
      papel,
      agora,
      id,
    });
  }

  async listar(): Promise<Usuario[]> {
    const r = await this.cx.execute<Linha>(`SELECT ${COLUNAS} FROM usuario ORDER BY nome, id`);
    return (r.rows ?? []).map(paraUsuario);
  }

  async excluir(id: number): Promise<void> {
    await this.cx.execute('DELETE FROM usuario WHERE id = :id', { id });
  }
}
