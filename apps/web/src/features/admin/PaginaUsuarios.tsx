import { CODIGOS, type LinkRedefinicaoDto, type UsuarioAdminDto } from '@extrato/shared';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PERIGO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useControleSessao, useSessao } from '../auth/ProvedorSessao';
import { useFilaOffline } from '../lancamentos/ProvedorFilaOffline';
import { useAlterarPapel, useBloquear, useDesbloquear, useLinkRedefinicao, useUsuarios } from './api';
import { DialogoAssinatura } from './DialogoAssinatura';
import { DialogoExcluirUsuario } from './DialogoExcluirUsuario';
import { DialogoLimitesToken } from './DialogoLimitesToken';
import { DialogoPagamento } from './DialogoPagamento';
import { FormularioPapel } from './FormularioPapel';
import { LinkCopiavel } from './LinkCopiavel';
import { usePermissoes } from './permissoes';

function mensagemDaAcao(e: unknown): string {
  if (e instanceof ErroApi && e.code === CODIGOS.ULTIMO_ADMIN) return textos.admin.ultimoAdmin;
  if (e instanceof ErroApi && e.code === CODIGOS.CONTA_SUSPENSA) {
    return textos.admin.linkRecusadoBloqueado;
  }
  return mensagemDoErro(e);
}

function LinhaUsuario({
  usuario,
  onExcluido,
  excluindo,
  onAlternarExclusao,
}: {
  usuario: UsuarioAdminDto;
  onExcluido(u: UsuarioAdminDto): void;
  /** O diálogo de exclusão desta linha está aberto (um por vez na página). */
  excluindo: boolean;
  onAlternarExclusao(aberto: boolean): void;
}) {
  const bloquear = useBloquear();
  const desbloquear = useDesbloquear();
  const alterarPapel = useAlterarPapel();
  const linkRedefinicao = useLinkRedefinicao();
  const [menuAberto, setMenuAberto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [limitesAberto, setLimitesAberto] = useState(false);
  const [planoAberto, setPlanoAberto] = useState(false);
  const [pagamentoAberto, setPagamentoAberto] = useState(false);
  const botaoMenu = useRef<HTMLButtonElement>(null);
  const [papelAberto, setPapelAberto] = useState(false);
  const [redefinicao, setRedefinicao] = useState<LinkRedefinicaoDto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ocupado =
    bloquear.isPending || desbloquear.isPending || alterarPapel.isPending || linkRedefinicao.isPending;
  const bloqueado = usuario.status === 'BLOQUEADO';
  const { pode } = usePermissoes();
  const sistema = pode('SISTEMA');
  // RN-PAP-02: quem não é ADMIN só age sobre conta comum, e nunca sobre a própria.
  const alcanca = sistema || usuario.papel === 'USER';
  const atende = alcanca && pode('CONTAS_ATENDER');
  const registra = alcanca && pode('PAGAMENTO_REGISTRAR');

  async function executar(acao: () => Promise<unknown>) {
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDaAcao(e));
    } finally {
      setMenuAberto(false);
    }
  }

  function fecharPapel() {
    setPapelAberto(false);
    botaoMenu.current?.focus();
  }

  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-linha p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <p className="font-medium">{`${usuario.nome} · ${textos.admin.papeis[usuario.papel]} · ${textos.admin.status[usuario.status]}`}</p>
          <p className="text-sm">
            {usuario.email}
            {usuario.emailVerificado === false ? ` · ${textos.adminPlanos.emailNaoVerificado}` : ''}
          </p>
          {usuario.assinatura && (
            <>
              <p className="text-sm">
                {textos.adminPlanos.resumo(
                  usuario.assinatura.plano.nome,
                  textos.adminPlanos.status_[usuario.assinatura.status],
                )}
              </p>
              <p className="text-sm text-texto-2">
                {textos.adminPlanos.uso(
                  Object.entries(usuario.assinatura.uso)
                    .map(([r, n]) => `${textos.plano.recursos[r as keyof typeof textos.plano.recursos]} ${n}`)
                    .join(' · '),
                )}
              </p>
            </>
          )}
          <p className="text-sm">
            {usuario.ultimoAcessoEm
              ? `${textos.admin.ultimoAcesso}: ${formatarDataHora(usuario.ultimoAcessoEm)}`
              : textos.admin.nunca}
          </p>
        </div>
        {(atende || registra) && (
          <button
            ref={botaoMenu}
            type="button"
            className={BOTAO_SECUNDARIO}
            aria-label={textos.admin.acoesDe(usuario.nome)}
            aria-expanded={menuAberto}
            onClick={() => setMenuAberto((a) => !a)}
          >
            <span aria-hidden="true">⋯</span>
          </button>
        )}
      </div>
      {menuAberto && (
        <ul aria-label={textos.admin.acoesDaConta} className="flex flex-col items-start gap-1">
          {atende && (
            <li>
              {bloqueado ? (
                <button
                  type="button"
                  className={BOTAO_SECUNDARIO}
                  disabled={ocupado}
                  onClick={() => void executar(() => desbloquear.mutateAsync(usuario.id))}
                >
                  {textos.admin.desbloquear}
                </button>
              ) : (
                <button
                  type="button"
                  className={BOTAO_SECUNDARIO}
                  disabled={ocupado}
                  onClick={() => {
                    setMenuAberto(false);
                    setConfirmando(true);
                  }}
                >
                  {textos.admin.bloquear}
                </button>
              )}
            </li>
          )}
          {sistema && (
            <li>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                disabled={ocupado}
                onClick={() => {
                  setMenuAberto(false);
                  setPapelAberto(true);
                }}
              >
                {textos.admin.alterarPapel}
              </button>
            </li>
          )}
          {atende && (
            <li>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                disabled={ocupado}
                onClick={() => {
                  setRedefinicao(null);
                  void executar(async () => setRedefinicao(await linkRedefinicao.mutateAsync(usuario.id)));
                }}
              >
                {sistema ? textos.admin.linkRedefinicao : textos.admin.enviarRedefinicao}
              </button>
            </li>
          )}
          {sistema && (
            <li>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                disabled={ocupado}
                onClick={() => {
                  setMenuAberto(false);
                  setLimitesAberto(true);
                }}
              >
                {textos.admin.limitesToken}
              </button>
            </li>
          )}
          {sistema && (
            <li>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                disabled={ocupado}
                onClick={() => {
                  setMenuAberto(false);
                  setPlanoAberto(true);
                }}
              >
                {textos.adminPlanos.menuPlano}
              </button>
            </li>
          )}
          {registra && (
            <li>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                disabled={ocupado}
                onClick={() => {
                  setMenuAberto(false);
                  setPagamentoAberto(true);
                }}
              >
                {textos.adminCobranca.registrar}
              </button>
            </li>
          )}
          {sistema && (
            <li>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                disabled={ocupado}
                onClick={() => {
                  setMenuAberto(false);
                  onAlternarExclusao(true);
                }}
              >
                {textos.admin.excluir}
              </button>
            </li>
          )}
        </ul>
      )}
      {papelAberto && (
        <FormularioPapel
          usuario={usuario}
          ocupado={ocupado}
          onSalvar={(papel) =>
            void executar(() => alterarPapel.mutateAsync({ id: usuario.id, papel })).then(fecharPapel)
          }
          onFechar={fecharPapel}
        />
      )}
      {planoAberto && (
        <DialogoAssinatura
          usuario={usuario}
          onFechar={() => {
            setPlanoAberto(false);
            botaoMenu.current?.focus();
          }}
        />
      )}
      {pagamentoAberto && (
        <DialogoPagamento
          usuario={usuario}
          onFechar={() => {
            setPagamentoAberto(false);
            botaoMenu.current?.focus();
          }}
        />
      )}
      {limitesAberto && (
        <DialogoLimitesToken
          usuario={usuario}
          onFechar={() => {
            setLimitesAberto(false);
            botaoMenu.current?.focus();
          }}
        />
      )}
      {excluindo && (
        <DialogoExcluirUsuario
          usuario={usuario}
          onExcluido={onExcluido}
          onFechar={() => {
            onAlternarExclusao(false);
            botaoMenu.current?.focus();
          }}
        />
      )}
      {confirmando && (
        <div className="flex flex-col items-start gap-2">
          <p>{textos.admin.confirmarBloqueio(usuario.nome)}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={BOTAO_PERIGO}
              disabled={ocupado}
              onClick={() =>
                void executar(() => bloquear.mutateAsync(usuario.id)).then(() => setConfirmando(false))
              }
            >
              {textos.admin.confirmar}
            </button>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setConfirmando(false)}>
              {textos.admin.cancelar}
            </button>
          </div>
        </div>
      )}
      {redefinicao?.link && <LinkCopiavel key={redefinicao.link} link={redefinicao.link} />}
      {redefinicao && !redefinicao.link && (
        <Aviso tom={redefinicao.emailEnviado ? 'sucesso' : 'erro'}>
          {redefinicao.emailEnviado
            ? textos.admin.redefinicaoEnviada(usuario.email)
            : textos.admin.redefinicaoNaoEnviada}
        </Aviso>
      )}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </li>
  );
}

export function PaginaUsuarios() {
  const { pode } = usePermissoes();
  const consulta = useUsuarios();
  const titulo = useRef<HTMLHeadingElement>(null);
  const sessao = useControleSessao();
  const estado = useSessao();
  const fila = useFilaOffline();
  // S-23: um diálogo de exclusão por vez; abrir o de outra linha fecha o anterior.
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLowerCase();
  const itens = (consulta.data?.itens ?? []).filter(
    (u) =>
      termo === '' ||
      [u.nome, u.email, u.assinatura?.plano.nome ?? ''].some((t) => t.toLowerCase().includes(termo)),
  );

  function aoExcluir(u: UsuarioAdminDto) {
    setExcluindoId(null);
    if (estado.status === 'autenticado' && estado.usuario.id === u.id) {
      // O admin excluiu a si mesmo: a sessão acabou e os dados locais dele saem do aparelho (HU-30).
      void fila.apagarTudo().catch(() => {});
      sessao.limpar({ motivo: 'conta-excluida' });
      return;
    }
    // A linha some da lista: o foco vai para um alvo estável.
    titulo.current?.focus();
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 ref={titulo} tabIndex={-1} className="text-xl font-bold">
          {textos.admin.usuarios}
        </h1>
        {pode('SISTEMA') && (
          <Link to="/mais/admin/convites" className={LINK} aria-label={textos.admin.adicionarConvite}>
            <span aria-hidden="true">[+]</span>
          </Link>
        )}
      </div>
      <Aviso tom="info">{textos.admin.avisoPrivacidade}</Aviso>
      <CampoTexto
        rotulo={textos.adminPlanos.buscar}
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.estado.vazio }}>
        {itens.length === 0 && <p>{textos.adminPlanos.semResultado}</p>}
        <ul className="flex flex-col gap-3">
          {itens.map((u) => (
            <LinhaUsuario
              key={u.id}
              usuario={u}
              onExcluido={aoExcluir}
              excluindo={excluindoId === u.id}
              onAlternarExclusao={(aberto) =>
                setExcluindoId((atual) => (aberto ? u.id : atual === u.id ? null : atual))
              }
            />
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
