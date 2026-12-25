import {
  CONVENCOES_COMPETENCIA,
  type PreferenciasDto,
  type PreferenciasEntrada,
  preferenciasSchema,
} from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { type UseFormRegister, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useMeuPlano } from '../plano/api';
import { usePreferencias, useSalvarPreferencias } from './api';

const FUSOS = textos.preferencias.fusos;

const CAIXA = 'flex min-h-11 items-center gap-3';

/** RN-LEM-01: dois lembretes independentes. Sem envio de e-mail no servidor, ficam desativados com o motivo. */
function Lembretes({
  disponiveis,
  register,
}: {
  disponiveis: boolean;
  register: UseFormRegister<PreferenciasEntrada>;
}) {
  const ajuda = 'pref-lembretes-ajuda';
  return (
    <fieldset aria-describedby={disponiveis ? ajuda : undefined}>
      <legend className="text-sm font-medium">{textos.preferencias.lembretes}</legend>
      {(['lembrarFaturas', 'lembrarFixos'] as const).map((campo) => (
        <label key={campo} className={CAIXA}>
          <input
            type="checkbox"
            className="size-5"
            {...register(campo)}
            disabled={!disponiveis}
            aria-describedby={disponiveis ? undefined : ajuda}
          />
          {textos.preferencias[campo]}
        </label>
      ))}
      <p id={ajuda} className="text-sm">
        {disponiveis ? textos.preferencias.lembretesAjuda : textos.preferencias.lembretesIndisponiveis}
      </p>
    </fieldset>
  );
}

function Formulario({ atuais, comOrcamento }: { atuais: PreferenciasDto; comOrcamento: boolean }) {
  const salvar = useSalvarPreferencias();
  const [salvas, setSalvas] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<PreferenciasEntrada>({ resolver: zodResolver(preferenciasSchema), defaultValues: atuais });
  const ligado = watch('modoOrcamento');
  const soma = (['pctNecessidades', 'pctDesejos', 'pctPoupanca'] as const).reduce(
    (a, c) => a + (Number(watch(c)) || 0),
    0,
  );
  const pct = { setValueAs: (v: unknown) => (v === '' ? Number.NaN : Number(v)) };
  const modo = register('modoOrcamento');
  // RN-ORC-07: desligar o modo descarta edições de percentuais (voltam aos gravados).
  function restaurarPercentuais() {
    setValue('pctNecessidades', atuais.pctNecessidades);
    setValue('pctDesejos', atuais.pctDesejos);
    setValue('pctPoupanca', atuais.pctPoupanca);
    clearErrors(['pctNecessidades', 'pctDesejos', 'pctPoupanca']);
  }
  const fusos = FUSOS.includes(atuais.fuso) ? FUSOS : [...FUSOS, atuais.fuso];

  async function enviar(dados: PreferenciasEntrada) {
    setSalvas(false);
    setMensagem(null);
    try {
      await salvar.mutateAsync(dados);
      setSalvas(true);
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['toleranciaDias', 'fuso', 'pctNecessidades']))
        setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex max-w-sm flex-col gap-8">
      {salvas && <Aviso tom="sucesso">{textos.preferencias.salvas}</Aviso>}
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      {comOrcamento && (
        <section aria-labelledby="titulo-orcamento">
          <h2 id="titulo-orcamento" className="text-xl font-bold">
            {textos.preferencias.orcamento}
          </h2>
          <label className={`${CAIXA} mt-2`}>
            <input
              type="checkbox"
              className="size-5"
              {...modo}
              onChange={(e) => {
                if (!e.target.checked) restaurarPercentuais();
                return modo.onChange(e);
              }}
            />
            {textos.preferencias.modo503020}
          </label>
          {ligado && (
            <div className="mt-3 flex flex-col gap-3">
              <CampoTexto
                rotulo={textos.orcamento.percentual(textos.orcamento.grupos.NECESSIDADES)}
                type="number"
                inputMode="numeric"
                erro={errors.pctNecessidades?.message}
                {...register('pctNecessidades', pct)}
              />
              <CampoTexto
                rotulo={textos.orcamento.percentual(textos.orcamento.grupos.DESEJOS)}
                type="number"
                inputMode="numeric"
                erro={errors.pctDesejos?.message}
                {...register('pctDesejos', pct)}
              />
              <CampoTexto
                rotulo={textos.orcamento.percentual(textos.orcamento.grupos.POUPANCA_DIVIDAS)}
                type="number"
                inputMode="numeric"
                erro={errors.pctPoupanca?.message}
                {...register('pctPoupanca', pct)}
              />
              <p className="text-sm">{textos.orcamento.soma(soma)}</p>
              <Link to="/mais/cadastros?aba=categorias" className={LINK}>
                {textos.orcamento.classificarCategorias}
              </Link>
            </div>
          )}
        </section>
      )}
      <section aria-labelledby="titulo-preferencias" className="flex flex-col gap-4">
        <h2 id="titulo-preferencias" className="text-xl font-bold">
          {textos.preferencias.titulo}
        </h2>
        <CampoTexto
          rotulo={textos.preferencias.toleranciaDias}
          type="number"
          inputMode="numeric"
          erro={errors.toleranciaDias?.message}
          {...register('toleranciaDias', { setValueAs: (v) => (v === '' ? Number.NaN : Number(v)) })}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="pref-fuso" className="text-sm font-medium">
            {textos.preferencias.fuso}
          </label>
          <select
            id="pref-fuso"
            className="min-h-11 rounded-xl border border-campo bg-superficie px-3 text-base text-texto"
            {...register('fuso')}
          >
            {fusos.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="pref-convencao" className="text-sm font-medium">
            {textos.preferencias.convencaoCompetencia}
          </label>
          <select
            id="pref-convencao"
            aria-describedby="pref-convencao-ajuda"
            className="min-h-11 rounded-xl border border-campo bg-superficie px-3 text-base text-texto"
            {...register('convencaoCompetencia')}
          >
            {CONVENCOES_COMPETENCIA.map((c) => (
              <option key={c} value={c}>
                {textos.preferencias.convencoes[c]}
              </option>
            ))}
          </select>
          <p id="pref-convencao-ajuda" className="text-sm">
            {textos.preferencias.convencaoAjuda}
          </p>
        </div>
        <label className={CAIXA}>
          <input type="checkbox" className="size-5" {...register('incluirTerceirosNoSaldo')} />
          {textos.preferencias.terceirosNoSaldo}
        </label>
        <div>
          <label className={CAIXA}>
            <input
              type="checkbox"
              className="size-5"
              aria-describedby="pref-teto-ajuda"
              {...register('tetoPorCategoria')}
            />
            {textos.preferencias.tetoPorCategoria}
          </label>
          <p id="pref-teto-ajuda" className="text-sm">
            {textos.preferencias.tetoAjuda}
          </p>
          {watch('tetoPorCategoria') && (
            <Link to="/mais/cadastros?aba=categorias" className={LINK}>
              {textos.preferencias.definirTetos}
            </Link>
          )}
        </div>
        <label className={CAIXA}>
          <input type="checkbox" className="size-5" {...register('usarLlm')} />
          {textos.preferencias.usarLlm}
        </label>
        <Lembretes disponiveis={atuais.lembretesDisponiveis} register={register} />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={salvar.isPending}>
          {textos.preferencias.salvar}
        </button>
      </section>
    </form>
  );
}

export function SecaoPreferencias() {
  const consulta = usePreferencias();
  const plano = useMeuPlano();
  // RN-FUN-01, D-03: fora do plano o modo não é mencionado. Se a consulta falhar, a seção aparece e o servidor decide.
  const comOrcamento = !plano.isPending && plano.data?.funcionalidades.modo503020 !== false;
  return (
    <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.estado.vazio }}>
      {consulta.data && <Formulario atuais={consulta.data} comOrcamento={comOrcamento} />}
    </EstadoConsulta>
  );
}
