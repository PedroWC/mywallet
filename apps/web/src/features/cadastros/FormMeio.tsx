import { type MeioPagamentoDto, type MeioPagamentoForm, meioPagamentoEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import type { NomeIcone } from '../../components/Icone';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { type MeioEntrada, useSalvarMeio } from './api';
import type { PropsForm } from './tipos';

const TIPOS = ['CREDITO', 'DEBITO', 'PIX', 'DINHEIRO', 'OUTRO'] as const;
const ICONES: Record<(typeof TIPOS)[number], NomeIcone> = {
  CREDITO: 'cartao',
  DEBITO: 'banco',
  PIX: 'raio',
  DINHEIRO: 'moedas',
  OUTRO: 'carteira',
};
const EMISSORES = ['C6', 'PICPAY', 'MERCADO_PAGO', 'GENERICO'] as const;
const dia = { setValueAs: (v: unknown) => (v === '' || v === undefined || v === null ? null : Number(v)) };

export function FormMeio({ item, aoConcluir, idForm, aoPendente }: PropsForm<MeioPagamentoDto>) {
  const salvar = useSalvarMeio();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const pendente = salvar.isPending;
  useEffect(() => aoPendente?.(pendente), [aoPendente, pendente]);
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
  const tipo = watch('tipo');
  const emissor = watch('emissor');
  const credito = tipo === 'CREDITO';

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
    <form id={idForm} noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-4">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{textos.cadastros.tipo}</span>
        <SeletorDeOpcoes
          rotulo={textos.cadastros.tipo}
          opcoes={TIPOS.map((t) => ({ id: t, rotulo: textos.cadastros.tipos[t], icone: ICONES[t] }))}
          valor={tipo}
          onChange={(t) => {
            setValue('tipo', t);
            // Campos de crédito saem da tela: zera o valor para que não invalide o envio às escuras.
            if (t !== 'CREDITO') {
              setValue('diaFechamento', null);
              setValue('diaVencimento', null);
              setValue('emissor', null);
            } else {
              setValue('emissor', 'GENERICO');
            }
          }}
        />
      </div>
      {credito && (
        <>
          <div className="grid grid-cols-2 gap-3">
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
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{textos.cadastros.emissor}</span>
            <SeletorDeOpcoes
              rotulo={textos.cadastros.emissor}
              opcoes={EMISSORES.map((e) => ({ id: e, rotulo: textos.cadastros.emissores[e] }))}
              valor={(emissor ?? 'GENERICO') as (typeof EMISSORES)[number]}
              onChange={(e) => setValue('emissor', e)}
            />
            <p className="text-sm text-texto-2">{textos.cadastros.emissorAjuda}</p>
          </div>
        </>
      )}
    </form>
  );
}
