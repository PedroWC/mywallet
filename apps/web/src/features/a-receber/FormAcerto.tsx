import { acertoEntradaSchema, parseValorBRL } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useChaveIdempotencia } from '../lancamentos/useChaveIdempotencia';
import { useRegistrarAcerto } from './api';

const T = textos.aReceber;

interface Campos {
  valor: string;
  data: string;
  sentido: 'RECEBIDO' | 'PAGO';
  observacao: string;
}

/** HU-23 #3: acerto registrado com `Idempotency-Key` (RNF-21) e guarda contra duplo envio. */
export function FormAcerto({
  responsavelId,
  hoje,
  aoConcluir,
  aoCancelar,
}: {
  responsavelId: number;
  hoje: string;
  aoConcluir(): void;
  aoCancelar(): void;
}) {
  const registrar = useRegistrarAcerto(responsavelId);
  const chaves = useChaveIdempotencia();
  const { anunciar } = useAvisos();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const enviando = useRef(false);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Campos>({ defaultValues: { valor: '', data: hoje, sentido: 'RECEBIDO', observacao: '' } });

  useEffect(() => setFocus('valor'), [setFocus]);
  // `hoje` pode chegar depois da montagem: só preenche se o campo ainda estiver vazio.
  useEffect(() => {
    if (hoje !== '' && getValues('data') === '') setValue('data', hoje);
  }, [hoje, getValues, setValue]);

  async function enviar(d: Campos) {
    if (enviando.current) return;
    setMensagem(null);
    const centavos = parseValorBRL(d.valor);
    if (centavos === null && d.valor.trim() !== '') {
      setError('valor', { type: 'validate', message: T.valorInvalido });
      setFocus('valor');
      return;
    }
    const validado = acertoEntradaSchema.safeParse({
      valor: centavos ?? 0,
      data: d.data,
      sentido: d.sentido,
      observacao: d.observacao.trim() === '' ? null : d.observacao,
    });
    if (!validado.success) {
      const vistos = new Set<string>();
      for (const issue of validado.error.issues) {
        const campo = String(issue.path[0]);
        if (vistos.has(campo) || !(campo === 'valor' || campo === 'data' || campo === 'observacao')) continue;
        vistos.add(campo);
        setError(campo, { type: 'validate', message: issue.message });
      }
      const primeiro = [...vistos][0];
      if (primeiro) setFocus(primeiro as keyof Campos);
      else setMensagem(textos.estado.erro);
      return;
    }
    const corpo = validado.data;
    enviando.current = true;
    try {
      await registrar.mutateAsync({ corpo, chave: chaves.chavePara(corpo) });
      chaves.renovar();
      anunciar(T.acertoSalvo);
      aoConcluir();
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['valor', 'data', 'observacao']))
        setMensagem(mensagemDoErro(e));
    } finally {
      enviando.current = false;
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto
        rotulo={T.valor}
        inputMode="decimal"
        autoComplete="off"
        erro={errors.valor?.message}
        {...register('valor')}
      />
      <CampoTexto rotulo={T.data} type="date" erro={errors.data?.message} {...register('data')} />
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium">{T.sentido}</legend>
        <div className="flex gap-4">
          {(['RECEBIDO', 'PAGO'] as const).map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-2 text-base">
              <input type="radio" value={s} className="size-5" {...register('sentido')} />
              {s === 'RECEBIDO' ? T.recebido : T.pago}
            </label>
          ))}
        </div>
      </fieldset>
      <CampoTexto rotulo={T.observacao} erro={errors.observacao?.message} {...register('observacao')} />
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={registrar.isPending}>
          {T.salvar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoCancelar}>
          {textos.lista.cancelar}
        </button>
      </div>
    </form>
  );
}
