import { descricaoComParcela } from '@extrato/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { ErroApi } from '../../lib/api';
import { textos } from '../../lib/textos';
import { useLancamento } from './api';
import { ConfirmarExclusao } from './ConfirmarExclusao';
import { FormLancamento } from './FormLancamento';

const T = textos.lista;

/** S-07: detalhe com edição e exclusão (HU-11). */
export function PaginaDetalheLancamento() {
  const { id } = useParams();
  const numero = Number(id);
  const navegar = useNavigate();
  const consulta = useLancamento(Number.isInteger(numero) && numero > 0 ? numero : null);
  const [excluindo, setExcluindo] = useState(false);
  const { abrir } = useFolhaLancamento();
  const voltar = () => navegar('/lancamentos');

  if (
    !Number.isInteger(numero) ||
    numero <= 0 ||
    (consulta.error instanceof ErroApi && consulta.error.status === 404)
  ) {
    return (
      <section className="flex flex-col gap-3">
        <h1>{T.detalhe}</h1>
        <Aviso tom="erro">{T.naoEncontrado}</Aviso>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <h1>{T.detalhe}</h1>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.naoEncontrado }}>
        {consulta.data && (
          <>
            {consulta.data.parcela && (
              <div className="flex flex-col items-start">
                <p className="font-medium">
                  {descricaoComParcela(consulta.data.estabelecimento, consulta.data.parcela)}
                </p>
                <Link to={`/mais/parcelas?id=${consulta.data.parcela.parcelamentoId}`} className={LINK}>
                  {textos.parcelas.verParcelamento}
                </Link>
              </div>
            )}
            {consulta.data.emFaturaFechada && (
              <p role="note" className="flex gap-2 rounded-xl border border-campo p-3 text-sm">
                <Icone nome="cadeado" className="size-4" />
                {textos.lancamento.faturaFechada}
              </p>
            )}
            <FormLancamento
              modo="edicao"
              inicial={consulta.data}
              onSalvo={voltar}
              travado={consulta.data.emFaturaFechada}
            />
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              onClick={() => consulta.data && abrir({ duplicarDe: consulta.data })}
            >
              {T.duplicar}
            </button>
            {consulta.data.tipo === 'DESPESA' && (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                onClick={() => consulta.data && abrir({ estornarDe: consulta.data })}
              >
                {T.estornar}
              </button>
            )}
            {consulta.data.emFaturaFechada ? null : excluindo ? (
              <ConfirmarExclusao
                id={consulta.data.id}
                onExcluido={voltar}
                onCancelar={() => setExcluindo(false)}
              />
            ) : (
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(true)}>
                {T.excluir}
              </button>
            )}
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
