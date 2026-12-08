import { type MeioPagamentoDto, type MeioPagamentoForm, meioPagamentoEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { type MeioEntrada, useSalvarMeio } from './api';
import { BOTAO_SECUNDARIO, CLASSE_SELECT } from './ListaCadastro';
import type { PropsForm } from './tipos';

const TIPOS = ['CREDITO', 'DEBITO', 'PIX', 'DINHEIRO', 'OUTRO'] as const;
const EMISSORES = ['C6', 'PICPAY', 'MERCADO_PAGO', 'GENERICO'] as const;
const dia = { setValueAs: (v: unknown) => (v === '' || v === undefined || v === null ? null : Number(v)) };

export function FormMeio({ item, aoConcluir }: PropsForm<MeioPagamentoDto>) {
  const salvar = useSalvarMeio();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    setValue,
    formState: { errors },
  } = useForm<MeioPagamentoForm, unknown, MeioEntrada>({
    resolver: zodResolver(meioPagamentoEntradaSchema),
    defaultValues: {
      nome: item?.nome ?? '',
      tipo: item?.tipo ?? 'CREDITO',
      diaFechamento: item?.diaFechamento ?? null,
      diaVencimento: item?.diaVencimento ?? null,
      emissor: item?.emissor ?? 'GENERICO',
    },
  });
  const credito = watch('tipo') === 'CREDITO';

  async function enviar(dados: MeioEntrada) {
    setMensagem(null);
    const corpo: MeioEntrada = credito
      ? dados
      : { ...dados, diaFechamento: null, diaVencimento: null, emissor: null };
    try {
      await salvar.mutateAsync({ id: item?.id, corpo });
      aoConcluir();
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['nome', 'diaFechamento', 'diaVencimento'])) {
        setMensagem(mensagemDoErro(e));
      }
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
      <div className="flex flex-col gap-1">
        <label htmlFor="meio-tipo" className="text-sm font-medium">
          {textos.cadastros.tipo}
        </label>
        <select
          id="meio-tipo"
          className={CLASSE_SELECT}
          {...register('tipo', {
            onChange: (e: { target: { value: string } }) => {
              // Campos de crédito saem da tela: zera o valor para que não invalide o envio às escuras.
              if (e.target.value !== 'CREDITO') {
                setValue('diaFechamento', null);
                setValue('diaVencimento', null);
                setValue('emissor', null);
              } else {
                setValue('emissor', 'GENERICO');
              }
            },
          })}
        >
          {TIPOS.map((t) => (
            <option key={t} value={t}>
              {textos.cadastros.tipos[t]}
            </option>
          ))}
        </select>
      </div>
      {credito && (
        <>
          <CampoTexto
            rotulo={textos.cadastros.diaFechamento}
            type="number"
            inputMode="numeric"
            erro={errors.diaFechamento?.message}
            {...register('diaFechamento', dia)}
          />
          <CampoTexto
            rotulo={textos.cadastros.diaVencimento}
            type="number"
            inputMode="numeric"
            erro={errors.diaVencimento?.message}
            {...register('diaVencimento', dia)}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor="meio-emissor" className="text-sm font-medium">
              {textos.cadastros.emissor}
            </label>
            <select id="meio-emissor" className={CLASSE_SELECT} {...register('emissor')}>
              {EMISSORES.map((e) => (
                <option key={e} value={e}>
                  {textos.cadastros.emissores[e]}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={salvar.isPending}>
          {textos.cadastros.salvar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoConcluir}>
          {textos.cadastros.cancelar}
        </button>
      </div>
    </form>
  );
}
