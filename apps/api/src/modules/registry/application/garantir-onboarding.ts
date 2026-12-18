import {
  CATEGORIAS_SUGERIDAS,
  NOME_CONTA_PROPRIA,
  nomeDoTitular,
  TIPO_CONTA_PROPRIA,
} from '../domain/onboarding-padrao';
import type { RepositoriosRegistry } from '../domain/repositorios';

/** RF-CAD-05: titular, conta própria e categorias sugeridas. O titular é indelével, então serve de marca. */
export async function garantirOnboarding(
  repos: RepositoriosRegistry,
  nomeUsuario: string,
): Promise<{ criado: boolean }> {
  if (await repos.responsaveis.titular()) return { criado: false };
  const chave = (n: string) => n.trim().toLowerCase();
  const nomeTitular = nomeDoTitular(nomeUsuario);
  // Backfill: responsável manual de mesmo nome (mesmo inativo) é promovido; o banco exige titular ativo.
  const manual = (await repos.responsaveis.listar({ incluirInativos: true })).find(
    (r) => chave(r.nome) === chave(nomeTitular),
  );
  if (manual) {
    if (!manual.ativo) await repos.responsaveis.definirAtivo(manual.id, true);
    const r = await repos.responsaveis.atualizar(manual.id, { nome: manual.nome, titular: true });
    if (!r.ok) throw r.erro;
  } else {
    const titular = await repos.responsaveis.criar({ nome: nomeTitular, titular: true });
    if (!titular.ok) throw titular.erro;
  }
  // Backfill de quem já cadastrou itens à mão: não duplica nome existente.
  const meios = new Set((await repos.meios.listar({ incluirInativos: true })).map((m) => chave(m.nome)));
  if (!meios.has(chave(NOME_CONTA_PROPRIA))) {
    const meio = await repos.meios.criar({
      nome: NOME_CONTA_PROPRIA,
      tipo: TIPO_CONTA_PROPRIA,
      diaFechamento: null,
      diaVencimento: null,
      emissor: null,
    });
    if (!meio.ok) throw meio.erro;
  }
  const existentes = new Set(
    (await repos.categorias.listar({ incluirInativos: true })).map((c) => chave(c.nome)),
  );
  for (const c of CATEGORIAS_SUGERIDAS) {
    if (existentes.has(chave(c.nome))) continue;
    const r = await repos.categorias.criar({
      nome: c.nome,
      grupoOrcamento: c.grupoOrcamento,
      combustivel: false,
    });
    if (!r.ok) throw r.erro;
  }
  return { criado: true };
}
