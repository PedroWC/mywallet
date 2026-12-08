import { solicitarRedefinicaoSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { textos } from '../../lib/textos';
import { useApi } from './ProvedorSessao';

type Saida = { email: string };

export function PaginaEsqueciSenha() {
  const api = useApi();
  const [estado, setEstado] = useState<'ocioso' | 'enviado' | 'erro'>('ocioso');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(solicitarRedefinicaoSchema) });

  async function enviar(dados: Saida) {
    setEstado('ocioso');
    try {
      await api.requisitar('/auth/senha/esqueci', { metodo: 'POST', corpo: dados, autenticado: false });
      setEstado('enviado');
    } catch {
      setEstado('erro');
    }
  }

  return (
    <main className="mx-auto max-w-sm p-4">
      <h1 className="text-xl font-semibold">{textos.paginas.esqueciSenha}</h1>
      <form noValidate onSubmit={handleSubmit(enviar)} className="mt-4 flex flex-col gap-4">
        {estado === 'enviado' && <Aviso tom="info">{textos.auth.linkEnviado}</Aviso>}
        {estado === 'erro' && <Aviso tom="erro">{textos.estado.erro}</Aviso>}
        <CampoTexto
          rotulo={textos.auth.email}
          type="email"
          autoComplete="email"
          inputMode="email"
          erro={errors.email?.message}
          {...register('email')}
        />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={isSubmitting}>
          {textos.auth.pedirLink}
        </button>
        <Link to="/entrar" className={LINK}>
          {textos.auth.entrar}
        </Link>
      </form>
    </main>
  );
}
