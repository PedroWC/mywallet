import type { MiddlewareHandler } from 'hono';
import type { GuardaDeCota } from '../../application/cota';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import type { AutenticadoPorToken } from '../../infra/http/token-api';
import type { Conexao } from '../../infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../infra/postgres/guarda-de-cota-postgres';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import { UnitOfWorkComCota } from '../../infra/postgres/unit-of-work-com-cota';
import { sha256Hex } from '../../infra/sha256';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import { AlterarSituacaoRecorrencia } from './application/alterar-situacao-recorrencia';
import { AtualizarLancamento } from './application/atualizar-lancamento';
import { AtualizarParcelamento } from './application/atualizar-parcelamento';
import { AtualizarRecorrencia } from './application/atualizar-recorrencia';
import { CancelarParcelamento } from './application/cancelar-parcelamento';
import { ClassificarLancamento } from './application/classificar-lancamento';
import type { ConsultaPorResponsavel } from './application/consulta-por-responsavel';
import { ConsultarEstatisticasVeiculo } from './application/consultar-estatisticas-veiculo';
import { ConsultarLancamento } from './application/consultar-lancamento';
import { ConsultarPadroes } from './application/consultar-padroes';
import { ConsultarParcelamento } from './application/consultar-parcelamento';
import { CriarEtiqueta } from './application/criar-etiqueta';
import { CriarLancamento } from './application/criar-lancamento';
import { CriarParcelamento } from './application/criar-parcelamento';
import { CriarRecorrencia } from './application/criar-recorrencia';
import type { DepsLedger } from './application/deps';
import { EditarEmLote } from './application/editar-em-lote';
import { EncerrarRecorrencia } from './application/encerrar-recorrencia';
import { ExcluirEtiqueta } from './application/excluir-etiqueta';
import { ExcluirLancamento } from './application/excluir-lancamento';
import { ExcluirRecorrencia } from './application/excluir-recorrencia';
import { ExportarMes } from './application/exportar-mes';
import {
  type FaturaFechadaGateway,
  FaturaFechadaSempreAberta,
  SemVinculoFatura,
  type VinculoFaturaGateway,
} from './application/fatura-gateways';
import { GerarFixos } from './application/gerar-fixos';
import type { GravadorDeImportados } from './application/importacao-lancamentos';
import type { LancamentoGateway } from './application/lancamento-gateway';
import { ListarCadastrosAgente } from './application/listar-cadastros-agente';
import { ListarEtiquetas } from './application/listar-etiquetas';
import { ListarLancamentos } from './application/listar-lancamentos';
import { ListarParcelamentos } from './application/listar-parcelamentos';
import { ListarRecorrencias } from './application/listar-recorrencias';
import { MoverCompetencia } from './application/mover-competencia';
import { ParcelasAVencer } from './application/parcelas-a-vencer';
import { PreviaGeracaoFixos } from './application/previa-geracao-fixos';
import { PreviaParcelamento } from './application/previa-parcelamento';
import { ProjetarProximosMeses } from './application/projetar-proximos-meses';
import { RenomearEtiqueta } from './application/renomear-etiqueta';
import { RestaurarLancamento } from './application/restaurar-lancamento';
import { SugerirEstabelecimentos } from './application/sugerir-estabelecimentos';
import { SugerirFixos } from './application/sugerir-fixos';
import { rotasLedger } from './http/rotas';
import { rotasAgente } from './http/rotas-agente';
import { rotasEtiquetas } from './http/rotas-etiquetas';
import { rotasParcelamentos } from './http/rotas-parcelamentos';
import { rotasRecorrencias } from './http/rotas-recorrencias';
import { ConsultaPorResponsavelPostgres } from './infra/consulta-por-responsavel-postgres';
import { DadosLedgerPostgres } from './infra/dados-do-usuario-postgres';
import { GravadorDeImportadosPostgres } from './infra/gravador-importados-postgres';
import { LancamentoGatewayPostgres } from './infra/lancamento-gateway-postgres';
import { criarRepositoriosLedger } from './infra/repositorios-postgres';

export type ModuloLedger = {
  montarRotas(v1: RotasV1, autenticado: MiddlewareHandler, autenticadoPorToken: AutenticadoPorToken): void;
  /** Porta de aplicação para o `importing` gravar lançamentos importados (RN-IMP-06). */
  gravadorDeImportados: (cx: Conexao, usuarioId: number) => GravadorDeImportados;
  /** Porta de aplicação para o `statement` conferir lançamentos (HU-20). */
  lancamentoGateway: (cx: Conexao, usuarioId: number) => LancamentoGateway;
  /** Porta de aplicação para o `settlement` somar o consumo por responsável (RN-ARE-02). */
  consultaPorResponsavel: (cx: Conexao, usuarioId: number) => ConsultaPorResponsavel;
};

const sempreAberta = new FaturaFechadaSempreAberta();
const semVinculo = new SemVinculoFatura();

export function criarModuloLedger(d: {
  pool: Pool;
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  /** Implementações do `statement` ligadas pela raiz; sem elas, nenhuma fatura (testes isolados). */
  faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
  vinculoFatura?: (cx: Conexao, usuarioId: number) => VinculoFaturaGateway;
  guarda?: GuardaDeCota<Conexao>;
}): ModuloLedger {
  const guarda = d.guarda ?? new GuardaDeCotaPostgres(d.relogio);
  const uow = new UnitOfWorkComCota(new UnitOfWorkPostgres(d.pool), guarda);
  const deps: DepsLedger<Conexao> = {
    guarda,
    repos: criarRepositoriosLedger,
    cadastros: d.consultaCadastros,
    faturaFechada: d.faturaFechada ?? (() => sempreAberta),
    vinculoFatura: d.vinculoFatura ?? (() => semVinculo),
    relogio: d.relogio,
    sha256: sha256Hex,
  };
  return {
    gravadorDeImportados: (cx, usuarioId) =>
      new GravadorDeImportadosPostgres(cx, usuarioId, d.consultaCadastros(cx, usuarioId)),
    consultaPorResponsavel: (cx, usuarioId) => new ConsultaPorResponsavelPostgres(cx, usuarioId),
    lancamentoGateway: (cx, usuarioId) =>
      new LancamentoGatewayPostgres(
        cx,
        usuarioId,
        d.consultaCadastros(cx, usuarioId),
        criarRepositoriosLedger(cx, usuarioId).lancamentos,
        d.relogio,
      ),
    montarRotas(v1, autenticado, autenticadoPorToken) {
      rotasAgente(v1, {
        autenticadoPorToken,
        criar: new CriarLancamento(uow, deps),
        cadastros: new ListarCadastrosAgente(uow, deps),
      });
      rotasLedger(v1, {
        autenticado,
        criar: new CriarLancamento(uow, deps),
        atualizar: new AtualizarLancamento(uow, deps),
        excluir: new ExcluirLancamento(uow, deps),
        restaurar: new RestaurarLancamento(uow, deps),
        consultar: new ConsultarLancamento(uow, deps),
        listar: new ListarLancamentos(uow, deps),
        sugerir: new SugerirEstabelecimentos(uow, deps),
        padroes: new ConsultarPadroes(uow, deps),
        classificar: new ClassificarLancamento(uow, deps),
        editarEmLote: new EditarEmLote(uow, deps),
        moverCompetencia: new MoverCompetencia(uow, deps),
        exportar: new ExportarMes(uow, deps),
        estatisticasVeiculo: new ConsultarEstatisticasVeiculo(uow, deps),
      });
      rotasEtiquetas(v1, {
        autenticado,
        listar: new ListarEtiquetas(uow, deps),
        criar: new CriarEtiqueta(uow, deps),
        renomear: new RenomearEtiqueta(uow, deps),
        excluir: new ExcluirEtiqueta(uow, deps),
      });
      rotasRecorrencias(v1, {
        autenticado,
        listar: new ListarRecorrencias(uow, deps),
        criar: new CriarRecorrencia(uow, deps),
        atualizar: new AtualizarRecorrencia(uow, deps),
        situacao: new AlterarSituacaoRecorrencia(uow, deps),
        encerrar: new EncerrarRecorrencia(uow, deps),
        excluir: new ExcluirRecorrencia(uow, deps),
        previa: new PreviaGeracaoFixos(uow, deps),
        gerar: new GerarFixos(uow, deps),
        sugestoes: new SugerirFixos(uow, deps),
      });
      rotasParcelamentos(v1, {
        autenticado,
        previa: new PreviaParcelamento(uow, deps),
        criar: new CriarParcelamento(uow, deps),
        listar: new ListarParcelamentos(uow, deps),
        aVencer: new ParcelasAVencer(uow, deps),
        projecao: new ProjetarProximosMeses(uow, deps),
        consultar: new ConsultarParcelamento(uow, deps),
        atualizar: new AtualizarParcelamento(uow, deps),
        cancelar: new CancelarParcelamento(uow, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `ledger` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosLedgerPostgres();
}

/** O que os lembretes de vencimento leem deste módulo (RN-LEM-02, RN-LEM-03). */
export { leituraParaLembretes } from './infra/lembretes-gateway-postgres';
