import {
  CODIGOS,
  type ConviteCriadoDto,
  type ConviteDto,
  criarConviteSchema,
  type Papel,
} from '@extrato/shared';
import { type FormEvent, useId, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PERIGO, BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useConvites, useCriarConvite, useReemitirConvite, useRevogarConvite } from './api';
import { ORDEM_DOS_PAPEIS } from './FormularioPapel';
import { LinkCopiavel } from './LinkCopiavel';

const VALIDADE_PADRAO = 7;

function PainelLink({ emitido }: { emitido: ConviteCriadoDto }) {
  return (
    <section
      aria-label={textos.admin.copiarLink}
      className="flex flex-col gap-3 rounded-2xl border border-linha p-3"
    >
      <Aviso tom={emitido.emailEnviado ? 'sucesso' : 'info'}>
        {emitido.emailEnviado ? textos.admin.emailEnviado : textos.admin.semEmail}
      </Aviso>
      <LinkCopiavel key={emitido.link} link={emitido.link} />
    </section>
  );
}

function FormularioConvite({ aoCriar }: { aoCriar: (c: ConviteCriadoDto) => void }) {
  const criar = useCriarConvite();
  const idPapel = useId();
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<Papel>('USER');
  const [validade, setValidade] = useState(String(VALIDADE_PADRAO));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [mensagem, setMensagem] = useState<string | null>(null);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setMensagem(null);
    const r = criarConviteSchema.safeParse({ email, papel, validadeDias: Number(validade) });
    if (!r.success) {
      const porCampo: Record<string, string> = {};
      for (const i of r.error.issues) porCampo[String(i.path[0])] ??= i.message;
      setErros(porCampo);
      return;
    }
    setErros({});
    try {
      const criado = await criar.mutateAsync(r.data);
      aoCriar(criado);
      setEmail('');
    } catch (e) {
      if (e instanceof ErroApi && e.code === CODIGOS.EMAIL_JA_CADASTRADO) {
        setErros({ email: textos.admin.emailJaCadastrado });
      } else {
        setMensagem(mensagemDoErro(e));
      }
    }
  }

  return (
    <form noValidate onSubmit={(ev) => void enviar(ev)} className="flex max-w-sm flex-col gap-4">
      <h2 className="text-xl font-bold">{textos.admin.novoConvite}</h2>
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <CampoTexto
        rotulo={textos.auth.email}
        type="email"
        autoComplete="off"
        value={email}
        onChange={(ev) => setEmail(ev.target.value)}
        erro={erros.email}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={idPapel} className="text-sm font-medium">
          {textos.admin.papel}
        </label>
        <select
          id={idPapel}
          value={papel}
          onChange={(ev) => setPapel(ev.target.value as Papel)}
          aria-describedby={`${idPapel}-ajuda`}
          className="min-h-11 rounded-xl border border-campo bg-superficie px-3 text-base text-texto"
        >
          {ORDEM_DOS_PAPEIS.map((p) => (
            <option key={p} value={p}>
              {textos.admin.papeis[p]}
            </option>
          ))}
        </select>
        <p id={`${idPapel}-ajuda`} className="text-sm text-texto-2">
          {textos.admin.papelExplicado[papel]}
        </p>
      </div>
      <CampoTexto
        rotulo={textos.admin.validadeDias}
        type="number"
        inputMode="numeric"
        min={1}
        max={30}
        value={validade}
        onChange={(ev) => setValidade(ev.target.value)}
        erro={erros.validadeDias}
      />
      <button type="submit" className={BOTAO_PRIMARIO} disabled={criar.isPending}>
        {textos.admin.criarConvite}
      </button>
    </form>
  );
}

function ItemConvite({
  convite,
  aoEmitir,
}: {
  convite: ConviteDto;
  aoEmitir: (c: ConviteCriadoDto) => void;
}) {
  const revogar = useRevogarConvite();
  const reemitir = useReemitirConvite();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pendente = convite.status === 'PENDENTE';
  const reemitivel = pendente || convite.status === 'EXPIRADO' || convite.status === 'REVOGADO';

  async function executar(acao: () => Promise<void>) {
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-linha p-3">
      <p className="font-medium">{convite.email}</p>
      <p className="text-sm">{`${textos.admin.papeis[convite.papel]} · ${textos.admin.status[convite.status]}`}</p>
      <p className="text-sm">{`${textos.admin.expiraEm} ${formatarDataHora(convite.expiraEm)}`}</p>
      <div className="flex flex-wrap gap-2">
        {pendente && !confirmando && (
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            disabled={reemitir.isPending || revogar.isPending}
            onClick={() => setConfirmando(true)}
          >
            {textos.admin.revogar}
          </button>
        )}
        {reemitivel && (
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            disabled={reemitir.isPending || revogar.isPending}
            onClick={() =>
              void executar(async () =>
                aoEmitir(await reemitir.mutateAsync({ id: convite.id, validadeDias: VALIDADE_PADRAO })),
              )
            }
          >
            {textos.admin.reemitir}
          </button>
        )}
      </div>
      {confirmando && (
        <div className="flex flex-col items-start gap-2">
          <p>{textos.admin.confirmarRevogacao(convite.email)}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={BOTAO_PERIGO}
              disabled={revogar.isPending}
              onClick={() => {
                setConfirmando(false);
                void executar(async () => {
                  await revogar.mutateAsync(convite.id);
                });
              }}
            >
              {textos.admin.confirmar}
            </button>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setConfirmando(false)}>
              {textos.admin.cancelar}
            </button>
          </div>
        </div>
      )}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </li>
  );
}

export function PaginaConvites() {
  const consulta = useConvites();
  const [emitido, setEmitido] = useState<ConviteCriadoDto | null>(null);
  return (
    <section className="flex flex-col gap-6">
      <CabecalhoSubpagina
        titulo={textos.admin.convites}
        voltarPara="/mais/admin"
        rotuloVoltar={textos.admin.titulo}
      />
      <FormularioConvite aoCriar={setEmitido} />
      {emitido && <PainelLink emitido={emitido} />}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.admin.semConvites }}>
        <ul className="flex flex-col gap-3">
          {consulta.data?.itens.map((c) => (
            <ItemConvite key={c.id} convite={c} aoEmitir={setEmitido} />
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
