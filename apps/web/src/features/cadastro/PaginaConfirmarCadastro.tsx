import { aceitarConviteFormSchema, type CadastroPendenteDto, CODIGOS, type SessaoDto } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useApi, useControleSessao } from '../auth/ProvedorSessao';

type Saida = { nome: string; senha: string; confirmacao: string };
const linkInvalido = (e: unknown) => e instanceof ErroApi && e.code === CODIGOS.TOKEN_INVALIDO;

/** A1: quem abriu o link do e-mail define nome e senha; só então a conta existe. */
export function PaginaConfirmarCadastro() {
  const { token = '' } = useParams();
  const api = useApi();
  const sessao = useControleSessao();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [invalido, setInvalido] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(aceitarConviteFormSchema) });
  const pendente = useQuery({
    queryKey: ['cadastro', 'confirmar', token],
    queryFn: () =>
      api.requisitar<CadastroPendenteDto>(`/cadastro/confirmar/${encodeURIComponent(token)}`, {
        autenticado: false,
      }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  async function enviar({ nome, senha }: Saida) {
    setMensagem(null);
    try {
      const s = await api.requisitar<SessaoDto>('/cadastro/confirmar', {
        metodo: 'POST',
        corpo: { token, nome, senha },
        autenticado: false,
      });
      queryClient.clear();
      sessao.definir(s);
      navigate('/mes', { replace: true });
    } catch (e) {
      if (linkInvalido(e)) setInvalido(true);
      else if (!aplicarErrosDosCampos(e, setError, ['nome', 'senha'])) setMensagem(mensagemDoErro(e));
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-sm bg-fundo p-4">
      <h1>{textos.cadastro.tituloConfirmar}</h1>
      <div className="mt-4">
        {invalido || linkInvalido(pendente.error) ? (
          <div className="flex flex-col gap-2">
            <Aviso tom="erro">{textos.auth.linkInvalido}</Aviso>
            <Link to="/cadastro" className={LINK}>
              {textos.auth.pedirOutroLink}
            </Link>
          </div>
        ) : (
          <EstadoConsulta consulta={pendente} vazio={{ mensagem: textos.estado.vazio }}>
            <form noValidate onSubmit={handleSubmit(enviar)} className="flex flex-col gap-4">
              {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
              <dl>
                <dt className="text-sm font-medium">{textos.auth.email}</dt>
                <dd className="min-h-11 break-all py-2">
                  {pendente.data?.email}
                  <p className="mt-1 text-sm">{textos.cadastro.soSeForSeu}</p>
                </dd>
              </dl>
              <CampoTexto
                rotulo={textos.auth.nome}
                autoComplete="name"
                erro={errors.nome?.message}
                {...register('nome')}
              />
              <CampoTexto
                rotulo={textos.auth.senha}
                type="password"
                autoComplete="new-password"
                erro={errors.senha?.message}
                {...register('senha')}
              />
              <CampoTexto
                rotulo={textos.auth.confirmacao}
                type="password"
                autoComplete="new-password"
                erro={errors.confirmacao?.message}
                {...register('confirmacao')}
              />
              <button type="submit" className={BOTAO_PRIMARIO} disabled={isSubmitting}>
                {textos.auth.criarConta}
              </button>
            </form>
          </EstadoConsulta>
        )}
      </div>
    </main>
  );
}
