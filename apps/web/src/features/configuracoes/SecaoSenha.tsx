import { trocarSenhaFormSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { formatarMmSs } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useContagemRegressiva } from '../../lib/useContagemRegressiva';
import { useApi } from '../auth/ProvedorSessao';

type Saida = { senhaAtual: string; novaSenha: string; confirmacao: string };

/** S-20: troca de senha (RF-AUT). */
export function SecaoSenha() {
  const api = useApi();
  const [trocada, setTrocada] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const { restante, bloqueado, iniciar, prefixo, sufixo } = useContagemRegressiva();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(trocarSenhaFormSchema) });

  async function trocar(dados: Saida) {
    setTrocada(false);
    setMensagem(null);
    try {
      await api.requisitar('/auth/senha', {
        metodo: 'PUT',
        corpo: { senhaAtual: dados.senhaAtual, novaSenha: dados.novaSenha },
      });
      reset();
      setTrocada(true);
    } catch (e) {
      if (e instanceof ErroApi && e.status === 423) {
        iniciar(e.dados?.segundosRestantes ?? 1);
      } else if (!aplicarErrosDosCampos(e, setError, ['senhaAtual', 'novaSenha']))
        setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <section aria-labelledby="titulo-seguranca">
      <h2 id="titulo-seguranca" className="text-xl font-bold">
        {textos.auth.seguranca}
      </h2>
      <form noValidate onSubmit={handleSubmit(trocar)} className="mt-4 flex max-w-sm flex-col gap-4">
        {trocada && <Aviso tom="sucesso">{textos.auth.senhaTrocada}</Aviso>}
        {bloqueado ? (
          <Aviso tom="erro">
            {prefixo}
            <span aria-live="off">{formatarMmSs(restante)}</span>
            {sufixo}
          </Aviso>
        ) : (
          mensagem && <Aviso tom="erro">{mensagem}</Aviso>
        )}
        <CampoTexto
          rotulo={textos.auth.senhaAtual}
          type="password"
          autoComplete="current-password"
          erro={errors.senhaAtual?.message}
          {...register('senhaAtual')}
        />
        <CampoTexto
          rotulo={textos.auth.novaSenha}
          type="password"
          autoComplete="new-password"
          erro={errors.novaSenha?.message}
          {...register('novaSenha')}
        />
        <CampoTexto
          rotulo={textos.auth.confirmacao}
          type="password"
          autoComplete="new-password"
          erro={errors.confirmacao?.message}
          {...register('confirmacao')}
        />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={bloqueado || isSubmitting}>
          {textos.auth.trocarSenha}
        </button>
      </form>
    </section>
  );
}
