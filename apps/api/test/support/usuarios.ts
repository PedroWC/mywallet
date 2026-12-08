import type { Pool } from '../../src/infra/oracle/pool';
import { UnitOfWorkOracle } from '../../src/infra/oracle/unit-of-work';
import type { Papel, StatusUsuario } from '../../src/modules/identity/domain/usuario';
import { HasherArgon2 } from '../../src/modules/identity/infra/hasher-argon2';
import { UsuarioRepositorioOracle } from '../../src/modules/identity/infra/usuario-repositorio-oracle';
import { ok } from '../../src/shared-kernel';

export type UsuarioDeTeste = { id: number; email: string; nome: string; senha: string; papel: Papel };

export const SENHA_PADRAO_TESTE = 'senha-de-teste-123';

const hasher = new HasherArgon2();
let hashPadrao: Promise<string> | undefined;

function hashDe(senha: string): Promise<string> {
  if (senha !== SENHA_PADRAO_TESTE) return hasher.gerar(senha);
  hashPadrao ??= hasher.gerar(senha);
  return hashPadrao;
}

export async function criarUsuarioDeTeste(
  pool: Pool,
  opcoes: { papel?: Papel; status?: StatusUsuario; senha?: string; email?: string; nome?: string } = {},
): Promise<UsuarioDeTeste> {
  const papel = opcoes.papel ?? 'USER';
  const senha = opcoes.senha ?? SENHA_PADRAO_TESTE;
  const email = (opcoes.email ?? `u-${crypto.randomUUID().slice(0, 8)}@teste.dev`).toLowerCase();
  const nome = opcoes.nome ?? 'Usuário de Teste';
  const senhaHash = await hashDe(senha);
  const r = await new UnitOfWorkOracle(pool).executar(async (cx) => {
    const repo = new UsuarioRepositorioOracle(cx);
    const criado = await repo.criar({ email, nome, senhaHash, papel });
    if (!criado.ok) return criado;
    if (opcoes.status && opcoes.status !== 'ATIVO') {
      await repo.atualizarStatus(criado.valor, opcoes.status, new Date());
    }
    return ok(criado.valor);
  });
  if (!r.ok) throw r.erro;
  return { id: r.valor, email, nome, senha, papel };
}
