import { loginEntradaSchema, type SessaoDto } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { formatarMmSs } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useApi, useControleSessao } from './ProvedorSessao';

type Saida = { email: string; senha: string };

export function PaginaEntrar() {
  const api = useApi();
  const sessao = useControleSessao();
  const queryClient = useQueryClient();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [limite, setLimite] = useState<number | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(loginEntradaSchema) });

  // Contagem a partir de um instante-limite: não deriva se a aba ficar em segundo plano.
  const restante = limite === null ? 0 : Math.max(0, Math.ceil((limite - agora) / 1000));
  const bloqueado = restante > 0;

  useEffect(() => {
    if (limite === null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setAgora(t);
      if (t >= limite) setLimite(null);
    }, 1000);
    return () => clearInterval(id);
  }, [limite]);

  // O alerta é anunciado uma vez; o contador fica fora do anúncio.
  const [antes = '', depois = ''] = textos.auth.bloqueioTemporario('\u0000').split('\u0000');

  async function enviar(dados: Saida) {
    setMensagem(null);
    try {
      const s = await api.requisitar<SessaoDto>('/auth/login', {
        metodo: 'POST',
        corpo: dados,
        autenticado: false,
      });
      // RotaPublica leva ao destino validado (state.de) ou a /mes.
      queryClient.clear();
      sessao.definir(s);
    } catch (e) {
      if (e instanceof ErroApi && e.status === 423) {
        const t = Date.now();
        setAgora(t);
        setLimite(t + Math.max(1, Math.ceil(e.dados?.segundosRestantes ?? 1)) * 1000);
      } else if (e instanceof ErroApi && e.status === 403 && e.code === 'CONTA_SUSPENSA') {
        setMensagem(textos.auth.contaSuspensa);
      } else if (e instanceof ErroApi && e.status === 429) {
        setMensagem(textos.auth.muitasRequisicoes);
      } else if (e instanceof ErroApi && e.status === 401) {
        setMensagem(textos.auth.credenciaisInvalidas);
      } else {
        setMensagem(textos.estado.erro);
      }
    }
  }

  return (
    <main className="mx-auto max-w-sm p-4">
      <h1 className="text-xl font-semibold">{textos.paginas.entrar}</h1>
      <form noValidate onSubmit={handleSubmit(enviar)} className="mt-4 flex flex-col gap-4">
        {bloqueado ? (
          <Aviso tom="erro">
            {antes}
            <span aria-live="off">{formatarMmSs(restante)}</span>
            {depois}
          </Aviso>
        ) : (
          mensagem && <Aviso tom="erro">{mensagem}</Aviso>
        )}
        <CampoTexto
          rotulo={textos.auth.email}
          type="email"
          autoComplete="username"
          inputMode="email"
          erro={errors.email?.message}
          {...register('email')}
        />
        <CampoTexto
          rotulo={textos.auth.senha}
          type="password"
          autoComplete="current-password"
          erro={errors.senha?.message}
          {...register('senha')}
        />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={bloqueado || isSubmitting}>
          {textos.auth.entrar}
        </button>
        <Link to="/esqueci-senha" className={LINK}>
          {textos.auth.esqueci}
        </Link>
      </form>
    </main>
  );
}
