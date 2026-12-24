import {
  CODIGOS,
  type EstadoCadastroDto,
  type RespostaGenericaDto,
  solicitarCadastroSchema,
} from '@extrato/shared';
import { type FormEvent, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useApi } from '../auth/ProvedorSessao';
import { useEstadoCadastro } from './api';
import { Captcha } from './Captcha';
import { LinksLegais } from './LinksLegais';

const T = textos.cadastro;
type Disponivel = {
  versoes: NonNullable<EstadoCadastroDto['versoes']>;
  chaveCaptcha: string;
  aberto: boolean;
};
type Erros = { email?: string; aceite?: string; captcha?: string };

/** A1 e A3: o mesmo formulário pede o cadastro (aberto) ou um lugar na lista de espera. */
function Formulario({ versoes, chaveCaptcha, aberto, aoMudar }: Disponivel & { aoMudar(): void }) {
  const api = useApi();
  const idErroAceite = useId();
  const campoEmail = useRef<HTMLInputElement>(null);
  const campoAceite = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [aceite, setAceite] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [rodada, setRodada] = useState(0);
  const [erros, setErros] = useState<Erros>({});
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pronto, setPronto] = useState<string | null>(null);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setMensagem(null);
    const lido = solicitarCadastroSchema.shape.email.safeParse(email);
    const novos: Erros = {
      ...(lido.success ? {} : { email: lido.error.issues[0]?.message ?? T.emailInvalido }),
      ...(aceite ? {} : { aceite: aberto ? T.aceiteFaltando : T.aceiteListaFaltando }),
      ...(token ? {} : { captcha: T.captchaFaltando }),
    };
    setErros(novos);
    if (novos.email) return campoEmail.current?.focus();
    if (novos.aceite) return campoAceite.current?.focus();
    if (!lido.success || !token) return;
    setEnviando(true);
    try {
      const r = await api.requisitar<RespostaGenericaDto>(
        aberto ? '/cadastro/solicitar' : '/cadastro/lista-de-espera',
        {
          metodo: 'POST',
          corpo: {
            email: lido.data,
            ...(aberto ? { versaoTermos: versoes.termos } : {}),
            versaoPrivacidade: versoes.privacidade,
            tokenCaptcha: token,
          },
          autenticado: false,
        },
      );
      setPronto(r.mensagem);
    } catch (e) {
      setMensagem(mensagemDoErro(e));
      setToken(null);
      setRodada((n) => n + 1);
      // O modo ou a versão dos textos mudou com a tela aberta: mostra o que vale agora.
      if (
        e instanceof ErroApi &&
        (e.code === CODIGOS.CADASTRO_FECHADO || e.code === CODIGOS.ACEITE_OBRIGATORIO)
      ) {
        setAceite(false);
        aoMudar();
      }
    } finally {
      setEnviando(false);
    }
  }

  if (pronto) {
    return (
      <div className="flex flex-col gap-2">
        <Aviso tom="sucesso">{pronto}</Aviso>
        {aberto && <p className="text-sm text-texto-2">{T.confiraSpam}</p>}
      </div>
    );
  }
  return (
    <form noValidate onSubmit={(ev) => void enviar(ev)} className="flex flex-col gap-4">
      <p className="text-texto-2">{aberto ? T.introAberto : T.introLista}</p>
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto
        ref={campoEmail}
        rotulo={textos.auth.email}
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(ev) => setEmail(ev.target.value)}
        erro={erros.email}
      />
      <div>
        <label className="flex min-h-11 items-center gap-3">
          <input
            ref={campoAceite}
            type="checkbox"
            className="size-5 shrink-0"
            checked={aceite}
            onChange={(ev) => setAceite(ev.target.checked)}
            aria-invalid={erros.aceite ? true : undefined}
            aria-describedby={erros.aceite ? idErroAceite : undefined}
          />
          {aberto ? T.aceito : T.aceitoLista}
        </label>
        {erros.aceite && (
          <p id={idErroAceite} role="alert" className="text-sm text-perigo">
            {erros.aceite}
          </p>
        )}
        <LinksLegais termos={aberto} />
      </div>
      <Captcha
        chave={chaveCaptcha}
        rodada={rodada}
        onToken={setToken}
        erro={token ? undefined : erros.captcha}
      />
      <button type="submit" className={BOTAO_PRIMARIO} disabled={enviando}>
        {aberto ? textos.auth.criarConta : T.entrarNaLista}
      </button>
    </form>
  );
}

export function PaginaCadastro() {
  const consulta = useEstadoCadastro();
  const e = consulta.data;
  const disponivel: Disponivel | null =
    e && e.modo !== 'FECHADO' && e.versoes && e.chaveCaptcha
      ? { versoes: e.versoes, chaveCaptcha: e.chaveCaptcha, aberto: e.modo === 'ABERTO' }
      : null;
  return (
    <main className="mx-auto min-h-dvh max-w-sm bg-fundo p-4">
      <p className="pt-8 text-3xl font-bold text-texto">{textos.marca}</p>
      <h1 className="mt-6">{e?.modo === 'LISTA_DE_ESPERA' ? T.tituloLista : T.titulo}</h1>
      <div className="mt-4 flex flex-col gap-4">
        <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.fechado }}>
          {disponivel ? (
            <Formulario {...disponivel} aoMudar={() => void consulta.refetch()} />
          ) : (
            <Aviso tom="info">{T.fechado}</Aviso>
          )}
        </EstadoConsulta>
        <Link to="/entrar" className={LINK}>
          {T.jaTenhoConta}
        </Link>
      </div>
    </main>
  );
}
