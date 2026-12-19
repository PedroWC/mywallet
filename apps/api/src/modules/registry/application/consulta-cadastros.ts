import type { ConvencaoCompetencia } from '../../../shared-kernel';
import type { Emissor, GrupoOrcamento, TipoMeio } from '../domain';
import type { Preferencias } from '../domain/parametros';
import type { RepositoriosRegistry } from '../domain/repositorios';

/** Erro reexportado para o `ledger` não depender do domínio do `registry`. */
export { cadastroInativo } from '../domain/erros';

/** Porta de aplicação consumida pelo `ledger` para validar referências (RN-CAD-03, RN-ISO-01). */
export interface ConsultaCadastros {
  meio(id: number): Promise<{
    id: number;
    nome: string;
    tipo: TipoMeio;
    diaFechamento: number | null;
    emissor: Emissor | null;
    ativo: boolean;
  } | null>;
  responsavel(id: number): Promise<{ id: number; nome: string; titular: boolean; ativo: boolean } | null>;
  /** Todos os responsáveis, inclusive inativos, por nome. */
  responsaveis(): Promise<{ id: number; nome: string; titular: boolean; ativo: boolean }[]>;
  categoria(
    id: number,
  ): Promise<{ id: number; nome: string; grupoOrcamento: GrupoOrcamento | null; ativo: boolean } | null>;
  categorias(): Promise<
    {
      id: number;
      nome: string;
      grupoOrcamento: GrupoOrcamento | null;
      ativo: boolean;
      combustivel: boolean;
    }[]
  >;
  /** Só os meios ativos, por nome: base da lista que o agente externo usa para traduzir "débito" em id. */
  meiosAtivos(): Promise<{ id: number; nome: string; tipo: TipoMeio }[]>;
  /** Só os veículos ativos, por nome: o agente informa `veiculoId` ao registrar um abastecimento. */
  veiculosAtivos(): Promise<{ id: number; nome: string; combustivelPadrao: string }[]>;
  preferencias(): Promise<Preferencias>;
  titular(): Promise<{ id: number; nome: string } | null>;
  primeiroMeioAtivo(): Promise<number | null>;
  fuso(): Promise<string>;
  /** Dados do meio que o `ledger` precisa para calcular a competência (RN-LAN-03). */
  meioParaCompetencia(id: number): Promise<{
    tipo: TipoMeio;
    diaFechamento: number | null;
    convencao: ConvencaoCompetencia;
  } | null>;
}

export function criarConsultaCadastros(repos: RepositoriosRegistry): ConsultaCadastros {
  return {
    async meio(id) {
      const m = await repos.meios.buscar(id);
      return (
        m && {
          id: m.id,
          nome: m.nome,
          tipo: m.tipo,
          diaFechamento: m.diaFechamento,
          emissor: m.emissor,
          ativo: m.ativo,
        }
      );
    },
    async responsavel(id) {
      const r = await repos.responsaveis.buscar(id);
      return r && { id: r.id, nome: r.nome, titular: r.titular, ativo: r.ativo };
    },
    async responsaveis() {
      const lista = await repos.responsaveis.listar({ incluirInativos: true });
      return lista
        .map((r) => ({ id: r.id, nome: r.nome, titular: r.titular, ativo: r.ativo }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async categoria(id) {
      const c = await repos.categorias.buscar(id);
      return c && { id: c.id, nome: c.nome, grupoOrcamento: c.grupoOrcamento, ativo: c.ativo };
    },
    /** Todas as categorias, inclusive inativas. */
    async categorias() {
      return (await repos.categorias.listar({ incluirInativos: true })).map((c) => ({
        id: c.id,
        nome: c.nome,
        grupoOrcamento: c.grupoOrcamento,
        ativo: c.ativo,
        combustivel: c.combustivel,
      }));
    },
    async veiculosAtivos() {
      return (await repos.veiculos.listar({ incluirInativos: false }))
        .map((v) => ({ id: v.id, nome: v.nome, combustivelPadrao: v.combustivelPadrao }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async meiosAtivos() {
      return (await repos.meios.listar({ incluirInativos: false }))
        .map((m) => ({ id: m.id, nome: m.nome, tipo: m.tipo }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async preferencias() {
      return repos.parametros.obter();
    },
    async titular() {
      const t = await repos.responsaveis.titular();
      return t && { id: t.id, nome: t.nome };
    },
    /** Meio ativo mais antigo (menor id): a "Conta própria" do onboarding, se ativa. */
    async primeiroMeioAtivo() {
      const ids = (await repos.meios.listar({ incluirInativos: false })).map((m) => m.id);
      return ids.length === 0 ? null : Math.min(...ids);
    },
    async fuso() {
      return (await repos.parametros.obter()).fuso;
    },
    async meioParaCompetencia(id) {
      const m = await repos.meios.buscar(id);
      if (!m) return null;
      const { convencaoCompetencia } = await repos.parametros.obter();
      return { tipo: m.tipo, diaFechamento: m.diaFechamento, convencao: convencaoCompetencia };
    },
  };
}
