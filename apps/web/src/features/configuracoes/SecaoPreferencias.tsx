import { type PreferenciasDto, preferenciasSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { usePreferencias, useSalvarPreferencias } from './api';

const FUSOS = [
  'America/Campo_Grande',
  'America/Sao_Paulo',
  'America/Cuiaba',
  'America/Manaus',
  'America/Porto_Velho',
  'America/Rio_Branco',
  'America/Belem',
  'America/Fortaleza',
  'America/Recife',
  'America/Noronha',
];

const CAIXA = 'flex min-h-11 items-center gap-3';

function Formulario({ atuais }: { atuais: PreferenciasDto }) {
  const salvar = useSalvarPreferencias();
  const [salvas, setSalvas] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PreferenciasDto>({ resolver: zodResolver(preferenciasSchema), defaultValues: atuais });
  const fusos = FUSOS.includes(atuais.fuso) ? FUSOS : [...FUSOS, atuais.fuso];

  async function enviar(dados: PreferenciasDto) {
    setSalvas(false);
    setMensagem(null);
    try {
      await salvar.mutateAsync(dados);
      setSalvas(true);
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['toleranciaDias', 'fuso'])) setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex max-w-sm flex-col gap-8">
      {salvas && <Aviso tom="sucesso">{textos.preferencias.salvas}</Aviso>}
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <section aria-labelledby="titulo-orcamento">
        <h2 id="titulo-orcamento" className="text-lg font-semibold">
          {textos.preferencias.orcamento}
        </h2>
        <label className={`${CAIXA} mt-2`}>
          <input type="checkbox" className="size-5" {...register('modoOrcamento')} />
          {textos.preferencias.modo503020}
        </label>
      </section>
      <section aria-labelledby="titulo-preferencias" className="flex flex-col gap-4">
        <h2 id="titulo-preferencias" className="text-lg font-semibold">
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
            className="min-h-11 rounded-md border border-slate-400 bg-white px-3 text-base text-slate-900 dark:bg-slate-900 dark:text-slate-100"
            {...register('fuso')}
          >
            {fusos.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <label className={CAIXA}>
          <input type="checkbox" className="size-5" {...register('incluirTerceirosNoSaldo')} />
          {textos.preferencias.terceirosNoSaldo}
        </label>
        <label className={CAIXA}>
          <input type="checkbox" className="size-5" {...register('usarLlm')} />
          {textos.preferencias.usarLlm}
        </label>
        <button type="submit" className={BOTAO_PRIMARIO} disabled={salvar.isPending}>
          {textos.preferencias.salvar}
        </button>
      </section>
    </form>
  );
}

export function SecaoPreferencias() {
  const consulta = usePreferencias();
  return (
    <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.estado.vazio }}>
      {consulta.data && <Formulario atuais={consulta.data} />}
    </EstadoConsulta>
  );
}
