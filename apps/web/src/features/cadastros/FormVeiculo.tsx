import type { VeiculoDto, VeiculoForm } from '@extrato/shared';
import { veiculoEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useSalvarVeiculo, type VeiculoEntrada } from './api';
import type { PropsForm } from './tipos';

const COMBUSTIVEIS = ['GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'OUTRO'] as const;

export function FormVeiculo({ item, aoConcluir }: PropsForm<VeiculoDto>) {
  const salvar = useSalvarVeiculo();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<VeiculoForm, unknown, VeiculoEntrada>({
    resolver: zodResolver(veiculoEntradaSchema),
    defaultValues: { nome: item?.nome ?? '', combustivelPadrao: item?.combustivelPadrao ?? 'GASOLINA' },
  });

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
    <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-3 py-2">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
      <div className="flex flex-col gap-1">
        <label htmlFor="veiculo-combustivel" className="text-sm font-medium">
          {textos.cadastros.combustivelPadrao}
        </label>
        <select id="veiculo-combustivel" className={CLASSE_SELECT} {...register('combustivelPadrao')}>
          {COMBUSTIVEIS.map((c) => (
            <option key={c} value={c}>
              {textos.cadastros.combustiveis[c]}
            </option>
          ))}
        </select>
      </div>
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
