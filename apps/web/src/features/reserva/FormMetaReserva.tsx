import { metaReservaSchema, parseValorBRL } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useDefinirMeta } from './api';

const T = textos.reserva;

interface Campos {
  tipo: 'VALOR' | 'PERCENTUAL' | 'NENHUMA';
  valor: string;
  percentual: string;
}

/** HU-24 #3: define a meta mensal (valor, percentual da receita ou nenhuma). */
export function FormMetaReserva({ aoConcluir, aoCancelar }: { aoConcluir(): void; aoCancelar(): void }) {
  const definir = useDefinirMeta();
  const { anunciar } = useAvisos();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const enviando = useRef(false);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<Campos>({ defaultValues: { tipo: 'VALOR', valor: '', percentual: '' } });
  const tipo = watch('tipo');

  useEffect(() => setFocus('tipo'), [setFocus]);

  async function enviar(d: Campos) {
    if (enviando.current) return;
    setMensagem(null);
    let candidato: unknown;
    if (d.tipo === 'VALOR') {
      const valor = parseValorBRL(d.valor);
      if (valor === null) {
        setError('valor', { type: 'validate', message: T.valorInvalido });
        setFocus('valor');
        return;
      }
      candidato = { tipo: 'VALOR', valor };
    } else if (d.tipo === 'PERCENTUAL') {
      const texto = d.percentual.trim();
      const percentual = /^\d{1,3}$/.test(texto) ? Number(texto) : Number.NaN;
      if (!Number.isFinite(percentual)) {
        setError('percentual', { type: 'validate', message: T.percentualInvalido });
        setFocus('percentual');
        return;
      }
      candidato = { tipo: 'PERCENTUAL', percentual };
    } else {
      candidato = { tipo: 'NENHUMA' };
    }
    const validado = metaReservaSchema.safeParse(candidato);
    if (!validado.success) {
      const campo = d.tipo === 'VALOR' ? 'valor' : 'percentual';
      setError(campo, { type: 'validate', message: validado.error.issues[0]?.message ?? T.valorInvalido });
      setFocus(campo);
      return;
    }
    enviando.current = true;
    try {
      await definir.mutateAsync(validado.data);
      anunciar(T.metaSalva);
      aoConcluir();
    } catch (e) {
      const campo = d.tipo === 'VALOR' ? 'valor' : 'percentual';
      if (d.tipo === 'NENHUMA' || !aplicarErrosDosCampos(e, setError, [campo]))
        setMensagem(mensagemDoErro(e));
    } finally {
      enviando.current = false;
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <div className="flex flex-col gap-1">
        <label htmlFor="meta-tipo" className="text-sm font-medium">
          {T.tipoMeta}
        </label>
        <select
          id="meta-tipo"
          className={CLASSE_SELECT}
          {...register('tipo', { onChange: () => clearErrors() })}
        >
          <option value="VALOR">{T.valor}</option>
          <option value="PERCENTUAL">{T.percentual}</option>
          <option value="NENHUMA">{T.nenhuma}</option>
        </select>
      </div>
      {tipo === 'VALOR' && (
        <CampoTexto
          rotulo={T.valor}
          inputMode="decimal"
          autoComplete="off"
          erro={errors.valor?.message}
          {...register('valor')}
        />
      )}
      {tipo === 'PERCENTUAL' && (
        <CampoTexto
          rotulo={T.percentual}
          inputMode="numeric"
          autoComplete="off"
          erro={errors.percentual?.message}
          {...register('percentual')}
        />
      )}
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={definir.isPending}>
          {T.salvarMeta}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoCancelar}>
          {textos.lista.cancelar}
        </button>
      </div>
    </form>
  );
}
