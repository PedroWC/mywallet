import {
  type ConfiguracaoCobrancaDto,
  configurarCobrancaSchema,
  criarCupomSchema,
  formatarBRL,
  type PlanoDto,
  type StatusDaCobrancaDto,
} from '@extrato/shared';
import { type FormEvent, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Interruptor } from '../../components/Interruptor';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import {
  useAlterarCupom,
  useCobrancasAdmin,
  useConfiguracaoCobranca,
  useConfigurarCobranca,
  useCriarCupom,
  useCupons,
  usePlanos,
} from './api';
import { usePermissoes } from './permissoes';

const T = textos.adminCobranca;
const C = textos.cobranca;
const STATUS = Object.keys(C.status) as StatusDaCobrancaDto[];

/** Primeira mensagem de cada campo, para mostrar junto dele. */
function errosPorCampo(issues: readonly { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const i of issues) erros[String(i.path[0])] ??= i.message;
  return erros;
}

function FormularioCobranca({ config, planos }: { config: ConfiguracaoCobrancaDto; planos: PlanoDto[] }) {
  const salvar = useConfigurarCobranca();
  const [vendaAtiva, setVendaAtiva] = useState(config.vendaAtiva);
  const [planoTeste, setPlanoTeste] = useState(config.planoTesteId ?? '');
  const [diasTeste, setDiasTeste] = useState(String(config.diasTeste));
  const [diasCarencia, setDiasCarencia] = useState(String(config.diasCarencia));
  const [erros, setErros] = useState<Record<string, string>>({});

  function enviar(e: FormEvent) {
    e.preventDefault();
    const numero = (t: string) => (t.trim() === '' ? Number.NaN : Number(t));
    const r = configurarCobrancaSchema.safeParse({
      vendaAtiva,
      planoTesteId: planoTeste === '' ? null : Number(planoTeste),
      diasTeste: numero(diasTeste),
      diasCarencia: numero(diasCarencia),
    });
    setErros(r.success ? {} : errosPorCampo(r.error.issues));
    if (r.success) salvar.mutate(r.data);
  }

  return (
    <form noValidate onSubmit={enviar} className={`${SUPERFICIE} flex flex-col gap-4 p-4`}>
      <Interruptor
        rotulo={T.venda}
        descricao={T.ajudaVenda}
        marcado={vendaAtiva}
        onChange={(v) => setVendaAtiva(v)}
      />
      {config.vendaAtiva && !config.vendaEfetiva && <Aviso tom="erro">{T.naoVale}</Aviso>}
      {config.faltas.length > 0 && (
        <div>
          <p className="font-medium">{T.falta}</p>
          <ul className="list-disc pl-5">
            {config.faltas.map((f) => (
              <li key={f}>{T.faltas[f]}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor="cobranca-plano-teste" className="text-sm font-medium">
          {T.planoTeste}
        </label>
        <select
          id="cobranca-plano-teste"
          className={CLASSE_SELECT}
          value={planoTeste}
          onChange={(e) => setPlanoTeste(e.target.value)}
        >
          <option value="">{T.semTeste}</option>
          {planos
            .filter((p) => (p.ativo && !p.padrao) || p.id === config.planoTesteId)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </select>
      </div>
      <CampoTexto
        rotulo={T.diasTeste}
        type="number"
        inputMode="numeric"
        value={diasTeste}
        erro={erros.diasTeste}
        onChange={(e) => setDiasTeste(e.target.value)}
      />
      <CampoTexto
        rotulo={T.diasCarencia}
        type="number"
        inputMode="numeric"
        value={diasCarencia}
        erro={erros.diasCarencia}
        onChange={(e) => setDiasCarencia(e.target.value)}
      />
      <p className="text-sm text-texto-2">{T.ajudaCarencia}</p>
      {salvar.isError && <Aviso tom="erro">{mensagemDoErro(salvar.error)}</Aviso>}
      {salvar.isSuccess && <Aviso tom="sucesso">{T.salvo}</Aviso>}
      <button type="submit" className={BOTAO_PRIMARIO} disabled={salvar.isPending}>
        {T.salvar}
      </button>
    </form>
  );
}

const CUPOM_VAZIO = { codigo: '', dias: '', validoAte: '', maxUsos: '' };

function SecaoCupons() {
  const cupons = useCupons();
  const criar = useCriarCupom();
  const alterar = useAlterarCupom();
  const [campos, setCampos] = useState(CUPOM_VAZIO);
  const [erros, setErros] = useState<Record<string, string>>({});
  const mudar = (campo: keyof typeof CUPOM_VAZIO) => (e: { target: { value: string } }) =>
    setCampos((c) => ({ ...c, [campo]: e.target.value }));

  function enviar(e: FormEvent) {
    e.preventDefault();
    const r = criarCupomSchema.safeParse({
      codigo: campos.codigo,
      dias: campos.dias.trim() === '' ? Number.NaN : Number(campos.dias),
      validoAte: campos.validoAte ? new Date(campos.validoAte).toISOString() : null,
      maxUsos: campos.maxUsos.trim() === '' ? null : Number(campos.maxUsos),
    });
    setErros(r.success ? {} : errosPorCampo(r.error.issues));
    if (r.success) criar.mutate(r.data, { onSuccess: () => setCampos(CUPOM_VAZIO) });
  }

  return (
    <section aria-labelledby="titulo-cupons" className="flex flex-col gap-3">
      <h2 id="titulo-cupons" className="text-xl font-bold">
        {T.cupons}
      </h2>
      <p className="text-sm text-texto-2">{T.ajudaCupons}</p>
      <EstadoConsulta consulta={cupons} vazio={{ mensagem: T.semCupons }}>
        {alterar.isError && <Aviso tom="erro">{mensagemDoErro(alterar.error)}</Aviso>}
        <ul className={`${SUPERFICIE} divide-y divide-linha`}>
          {cupons.data?.itens.map((c) => (
            <li key={c.id} className="px-4 py-1">
              <Interruptor
                rotulo={c.codigo}
                descricao={[
                  T.cupom(c.dias, c.usos, c.maxUsos),
                  ...(c.validoAte ? [T.cupomAte(formatarDataHora(c.validoAte))] : []),
                ].join(' · ')}
                marcado={c.ativo}
                desabilitado={alterar.isPending}
                onChange={(ativo) => alterar.mutate({ id: c.id, ativo })}
              />
            </li>
          ))}
        </ul>
      </EstadoConsulta>
      <form noValidate onSubmit={enviar} className={`${SUPERFICIE} flex flex-col gap-3 p-4`}>
        <CampoTexto
          rotulo={T.codigo}
          value={campos.codigo}
          maxLength={30}
          autoCapitalize="characters"
          erro={erros.codigo}
          onChange={mudar('codigo')}
        />
        <CampoTexto
          rotulo={T.dias}
          type="number"
          inputMode="numeric"
          value={campos.dias}
          erro={erros.dias}
          onChange={mudar('dias')}
        />
        <CampoTexto
          rotulo={T.validoAte}
          type="datetime-local"
          value={campos.validoAte}
          erro={erros.validoAte}
          onChange={mudar('validoAte')}
        />
        <CampoTexto
          rotulo={T.maxUsos}
          type="number"
          inputMode="numeric"
          value={campos.maxUsos}
          erro={erros.maxUsos}
          onChange={mudar('maxUsos')}
        />
        {criar.isError && <Aviso tom="erro">{mensagemDoErro(criar.error)}</Aviso>}
        {criar.isSuccess && <Aviso tom="sucesso">{T.cupomCriado}</Aviso>}
        <button type="submit" className={BOTAO_SECUNDARIO} disabled={criar.isPending}>
          {T.criarCupom}
        </button>
      </form>
    </section>
  );
}

/** D-13: o admin vê as cobranças do serviço, nunca as finanças da pessoa. */
function SecaoCobrancas() {
  const [status, setStatus] = useState<StatusDaCobrancaDto | ''>('');
  const consulta = useCobrancasAdmin(status);
  const itens = consulta.data?.pages.flatMap((p) => p.itens) ?? [];
  return (
    <section aria-labelledby="titulo-cobrancas" className="flex flex-col gap-3">
      <h2 id="titulo-cobrancas" className="text-xl font-bold">
        {T.cobrancas}
      </h2>
      <div className="flex flex-col gap-1">
        <label htmlFor="cobrancas-situacao" className="text-sm font-medium">
          {T.situacao}
        </label>
        <select
          id="cobrancas-situacao"
          className={CLASSE_SELECT}
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusDaCobrancaDto | '')}
        >
          <option value="">{T.todas}</option>
          {STATUS.map((s) => (
            <option key={s} value={s}>
              {C.status[s]}
            </option>
          ))}
        </select>
      </div>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: C.nenhuma }}>
        {consulta.data && itens.length === 0 && <p>{C.nenhuma}</p>}
        {itens.length > 0 && (
          <ul className={`${SUPERFICIE} divide-y divide-linha`} aria-label={T.cobrancas}>
            {itens.map((c) => (
              <li key={c.id} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium">{c.usuario?.nome ?? T.contaExcluida}</span>
                  <span className="shrink-0 font-medium">{formatarBRL(c.valorCentavos)}</span>
                </div>
                <p className="text-sm text-texto-2">
                  {[
                    c.plano,
                    C.meios[c.meio],
                    C.status[c.status],
                    formatarDataHora(c.pagoEm ?? c.criadoEm),
                  ].join(' · ')}
                </p>
                {c.observacao && <p className="break-words text-sm">{c.observacao}</p>}
                {c.divergencia && <Aviso tom="erro">{T.divergencias[c.divergencia]}</Aviso>}
              </li>
            ))}
          </ul>
        )}
        {consulta.hasNextPage && (
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            disabled={consulta.isFetchingNextPage}
            onClick={() => void consulta.fetchNextPage()}
          >
            {C.verMais}
          </button>
        )}
      </EstadoConsulta>
    </section>
  );
}

function SecaoVenda() {
  const config = useConfiguracaoCobranca();
  const planos = usePlanos();
  return (
    <EstadoConsulta consulta={config} vazio={{ mensagem: textos.estado.vazio }}>
      <EstadoConsulta consulta={planos} vazio={{ mensagem: textos.estado.vazio }}>
        {config.data && planos.data && <FormularioCobranca config={config.data} planos={planos.data.itens} />}
      </EstadoConsulta>
    </EstadoConsulta>
  );
}

/** B5, B6 e C3: as cobranças; e, para o ADMIN, a venda, o teste, a carência e os cupons (RN-PAP-01). */
export function PaginaCobranca() {
  const sistema = usePermissoes().pode('SISTEMA');
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais/admin" rotuloVoltar={textos.admin.titulo} />
      {sistema && <SecaoVenda />}
      {sistema && <SecaoCupons />}
      <SecaoCobrancas />
    </section>
  );
}
