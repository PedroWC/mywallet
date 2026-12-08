import type { ResponsavelDto } from '@extrato/shared';
import { responsavelEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { type ResponsavelEntrada, useSalvarResponsavel } from './api';
import { BOTAO_SECUNDARIO } from './ListaCadastro';
import type { PropsForm } from './tipos';

export function FormResponsavel({ item, aoConcluir }: PropsForm<ResponsavelDto>) {
  const salvar = useSalvarResponsavel();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ResponsavelEntrada>({
    resolver: zodResolver(responsavelEntradaSchema),
    defaultValues: { nome: item?.nome ?? '' },
  });

  async function enviar(corpo: ResponsavelEntrada) {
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
