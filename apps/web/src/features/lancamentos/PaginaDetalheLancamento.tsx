import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Folha } from '../../components/Folha';
import { Icone } from '../../components/Icone';
import { ErroApi } from '../../lib/api';
import { textos } from '../../lib/textos';
import { useLancamento } from './api';
import { ConfirmarExclusao } from './ConfirmarExclusao';
import { DetalheEmLeitura } from './DetalheEmLeitura';
import { FormLancamento } from './FormLancamento';

const T = textos.lista;

type Painel = 'editar' | 'acoes' | null;

/** S-07: detalhe em leitura; Editar e Mais ações abrem folhas (HU-11, T2-O5 UX-08). */
export function PaginaDetalheLancamento() {
  const { id } = useParams();
  const numero = Number(id);
  const navegar = useNavigate();
  const consulta = useLancamento(Number.isInteger(numero) && numero > 0 ? numero : null);
  const [painel, setPainel] = useState<Painel>(null);
  const [excluindo, setExcluindo] = useState(false);
  const { abrir } = useFolhaLancamento();
  const { anunciar } = useAvisos();
  const voltar = () => navegar('/lancamentos');
  const l = consulta.data;

  function fecharPainel() {
    setPainel(null);
    setExcluindo(false);
  }

  if (
    !Number.isInteger(numero) ||
    numero <= 0 ||
    (consulta.error instanceof ErroApi && consulta.error.status === 404)
  ) {
    return (
      <section className="flex flex-col gap-3">
        <CabecalhoSubpagina
          titulo={T.detalhe}
          voltarPara="/lancamentos"
          rotuloVoltar={textos.nav.lancamentos}
        />
        <Aviso tom="erro">{T.naoEncontrado}</Aviso>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina
        titulo={T.detalhe}
        voltarPara="/lancamentos"
        rotuloVoltar={textos.nav.lancamentos}
      />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.naoEncontrado }}>
        {l && (
          <>
            {l.parcela && (
              <Link to={`/mais/parcelas?id=${l.parcela.parcelamentoId}`} className={`${LINK} self-start`}>
                {textos.parcelas.verParcelamento}
              </Link>
            )}
            {l.emFaturaFechada && (
              <p role="note" className="flex gap-2 rounded-xl border border-campo p-3 text-sm">
                <Icone nome="cadeado" className="size-4" />
                {textos.lancamento.faturaFechada}
              </p>
            )}
            <DetalheEmLeitura l={l} />
            <div className="flex gap-2">
              <button
                type="button"
                className={`${BOTAO_PRIMARIO} flex-1`}
                onClick={() => setPainel('editar')}
              >
                {T.editar}
              </button>
              <button
                type="button"
                className={`${BOTAO_SECUNDARIO} flex-1`}
                onClick={() => setPainel('acoes')}
              >
                {T.maisAcoes}
              </button>
            </div>
            {painel === 'editar' && (
              <Folha titulo={T.editarLancamento} onFechar={fecharPainel} tamanho="largo">
                <FormLancamento
                  modo="edicao"
                  inicial={l}
                  onSalvo={() => {
                    fecharPainel();
                    anunciar(textos.lancamento.salvo);
                  }}
                  travado={l.emFaturaFechada}
                />
              </Folha>
            )}
            {painel === 'acoes' && (
              <Folha titulo={T.maisAcoes} onFechar={fecharPainel}>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    className={BOTAO_SECUNDARIO}
                    onClick={() => {
                      fecharPainel();
                      abrir({ duplicarDe: l });
                    }}
                  >
                    {T.duplicar}
                  </button>
                  {l.tipo === 'DESPESA' && (
                    <button
                      type="button"
                      className={BOTAO_SECUNDARIO}
                      onClick={() => {
                        fecharPainel();
                        abrir({ estornarDe: l });
                      }}
                    >
                      {T.estornar}
                    </button>
                  )}
                  {l.emFaturaFechada ? null : excluindo ? (
                    <ConfirmarExclusao id={l.id} onExcluido={voltar} onCancelar={() => setExcluindo(false)} />
                  ) : (
                    <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(true)}>
                      {T.excluir}
                    </button>
                  )}
                </div>
              </Folha>
            )}
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
