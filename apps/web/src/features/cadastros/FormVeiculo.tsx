import type { VeiculoDto, VeiculoForm } from '@extrato/shared';
import { veiculoEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useSalvarVeiculo, type VeiculoEntrada } from './api';
import type { PropsForm } from './tipos';

const COMBUSTIVEIS = ['GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'OUTRO'] as const;

export function FormVeiculo({ item, aoConcluir, idForm, aoPendente }: PropsForm<VeiculoDto>) {
  const salvar = useSalvarVeiculo();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const pendente = salvar.isPending;
  useEffect(() => aoPendente?.(pendente), [aoPendente, pendente]);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<VeiculoForm, unknown, VeiculoEntrada>({
    resolver: zodResolver(veiculoEntradaSchema),
    defaultValues: { nome: item?.nome ?? '', combustivelPadrao: item?.combustivelPadrao ?? 'GASOLINA' },
  });

  const combustivel = watch('combustivelPadrao');

  async function enviar(corpo: VeiculoEntrada) {
    setMensagem(null);
    try {
      await salvar.mutateAsync({ id: item?.id, corpo });
      aoConcluir();
    } catch (e) {
      if (!aplicarErrosDosCampos(e, setError, ['nome'])) setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <form id={idForm} noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-4">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{textos.cadastros.combustivelPadrao}</span>
        <SeletorDeOpcoes
          rotulo={textos.cadastros.combustivelPadrao}
          opcoes={COMBUSTIVEIS.map((c) => ({ id: c, rotulo: textos.cadastros.combustiveis[c] }))}
          valor={(combustivel ?? 'GASOLINA') as (typeof COMBUSTIVEIS)[number]}
          onChange={(c) => setValue('combustivelPadrao', c)}
        />
      </div>
    </form>
  );
}
