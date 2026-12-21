import type { ResponsavelDto } from '@extrato/shared';
import { responsavelEntradaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { type ResponsavelEntrada, useSalvarResponsavel } from './api';
import type { PropsForm } from './tipos';

export function FormResponsavel({ item, aoConcluir, idForm, aoPendente }: PropsForm<ResponsavelDto>) {
  const salvar = useSalvarResponsavel();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const pendente = salvar.isPending;
  useEffect(() => aoPendente?.(pendente), [aoPendente, pendente]);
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
    <form id={idForm} noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-4">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto rotulo={textos.cadastros.nome} erro={errors.nome?.message} {...register('nome')} />
    </form>
  );
}
