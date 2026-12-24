import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BOTAO_FANTASMA, BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useApi, useControleSessao } from '../auth/ProvedorSessao';
import { useEstadoCadastro } from './api';
import { LinksLegais } from './LinksLegais';

export const ROTA_MEUS_DADOS = '/mais/configuracoes/meus-dados';

/** RN-TER-02: ocupa o lugar do app até a pessoa aceitar as versões vigentes. */
export function AceiteDosTermos() {
  const api = useApi();
  const sessao = useControleSessao();
  const consulta = useEstadoCadastro();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function aceitar() {
    const versoes = consulta.data?.versoes;
    setErro(null);
    setEnviando(true);
    try {
      if (versoes) {
        await api.requisitar<void>('/eu/termos/aceitar', {
          metodo: 'POST',
          corpo: { versaoTermos: versoes.termos, versaoPrivacidade: versoes.privacidade },
        });
      }
      // O servidor diz se ainda falta algo: a sessão renovada traz `aceiteNecessario` atual.
      if ((await sessao.renovar()) === 'indeterminada') setErro(textos.estado.erro);
    } catch (e) {
      setErro(mensagemDoErro(e));
      void consulta.refetch();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col gap-4 bg-fundo p-4">
      <h1 className="pt-8">{textos.cadastro.tituloReaceite}</h1>
      <p>{textos.cadastro.introReaceite}</p>
      <LinksLegais />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.estado.vazio }}>
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        <button type="button" className={BOTAO_PRIMARIO} disabled={enviando} onClick={() => void aceitar()}>
          {textos.cadastro.aceitarEContinuar}
        </button>
      </EstadoConsulta>
      <p className="text-sm text-texto-2">{textos.cadastro.seNaoAceitar}</p>
      <Link to={ROTA_MEUS_DADOS} className={LINK}>
        {textos.cadastro.irParaMeusDados}
      </Link>
      <button type="button" className={BOTAO_FANTASMA} onClick={() => void sessao.sair()}>
        {textos.auth.sair}
      </button>
    </main>
  );
}
