import type { ResumoMesDto, TetoDoMesDto } from '@extrato/shared';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { LINK, SUPERFICIE } from '../../components/classes';
import { Icone, type NomeIcone } from '../../components/Icone';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { Secao } from '../../components/Secao';
import { Valor } from '../../components/Valor';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { usePreferencias } from '../configuracoes/api';

const T = textos.tetos;
const CATEGORIAS = '/mais/cadastros?aba=categorias';
/** Até aqui a lista aparece inteira; acima, os tetos dentro do limite ficam recolhidos. */
const MAXIMO_ABERTO = 5;
const LINHA =
  'flex min-h-[3.25rem] w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-fundo focus-visible:-outline-offset-2';

function Bola({ nome, alerta }: { nome: NomeIcone; alerta: boolean }) {
  return (
    <span
      className={`hidden size-9 shrink-0 items-center justify-center rounded-full bg-fundo min-[360px]:flex ${alerta ? 'text-alerta-texto' : 'text-ok-texto'}`}
    >
      <Icone nome={nome} className="size-[18px]" />
    </span>
  );
}

function LinhaDeTeto({ t, para }: { t: TetoDoMesDto; para: string }) {
  const formatarBRL = useFormatarBRL();
  const uso = t.uso ?? 0;
  const alerta = t.situacao !== 'NEUTRO';
  const resta = t.teto - t.consumo;
  const situacao = T.situacao[t.situacao];
  const [consumo, teto] = [formatarBRL(t.consumo), formatarBRL(t.teto)];
  return (
    <li className="relative border-t border-linha first:border-t-0">
      <meter
        aria-label={T.medidor(t.nome, consumo, teto, situacao)}
        value={Math.min(uso, 100)}
        min={0}
        max={100}
        className="sr-only"
      />
      <Link to={para} className={LINHA}>
        <Bola nome={alerta ? 'alerta' : 'check'} alerta={alerta} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium break-words">{t.nome}</span>
          <span className={`text-sm font-semibold ${alerta ? 'text-alerta-texto' : 'text-ok-texto'}`}>
            {situacao}, <span className="font-mono tabular-nums">{uso}%</span>
          </span>
          <span className="font-mono text-xs text-texto-2 tabular-nums">
            <span className="whitespace-nowrap">{consumo}</span> {T.de}{' '}
            <span className="whitespace-nowrap">{teto}</span>
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="text-xs text-texto-2">{resta < 0 ? T.passou : T.resta}</span>
          <Valor centavos={Math.abs(resta)} tom={resta < 0 ? 'alerta' : 'neutro'} />
        </span>
        <Icone nome="chevron" className="size-4 shrink-0 text-texto-2" />
      </Link>
    </li>
  );
}

/** S-04, RN-TET: primeiro o que passou ou está perto do teto; a situação sempre em texto, além da cor. */
export function TetosDoMes({
  tetos,
  competencia,
  periodo,
}: {
  tetos: TetoDoMesDto[];
  competencia: string;
  periodo: ResumoMesDto['periodo'];
}) {
  const [aberto, setAberto] = useState(false);
  const idDentro = useId();
  const comTerceiros = usePreferencias().data?.incluirTerceirosNoSaldo === true;
  const recolhe = tetos.length > MAXIMO_ABERTO;
  const dentro = recolhe ? tetos.filter((t) => t.situacao === 'NEUTRO') : [];
  const visiveis = recolhe ? tetos.filter((t) => t.situacao !== 'NEUTRO') : tetos;
  const linha = (t: TetoDoMesDto) => (
    <LinhaDeTeto
      key={t.categoriaId}
      t={t}
      para={`/lancamentos?competencia=${competencia}&categoriaId=${t.categoriaId}`}
    />
  );

  return (
    <Secao
      id="titulo-tetos"
      titulo={T.titulo}
      acao={
        tetos.length > 0 && (
          <Link to={CATEGORIAS} className={LINK}>
            {T.editar}
          </Link>
        )
      }
    >
      <p className="-mt-2 mb-3 text-sm text-texto-2">{comTerceiros ? T.comTerceiros : T.soMeu}</p>
      {tetos.length === 0 ? (
        periodo === 'PASSADO' ? (
          <p className="text-texto-2">{T.semTetoNoMes}</p>
        ) : (
          <GrupoDeLista>
            <LinhaDeLista
              icone="etiqueta"
              titulo={T.definirPrimeiro}
              subtitulo={T.definirAjuda}
              subtituloInteiro
              para={CATEGORIAS}
            />
          </GrupoDeLista>
        )
      ) : (
        <div className={`overflow-hidden ${SUPERFICIE}`}>
          {visiveis.length > 0 && <ul>{visiveis.map(linha)}</ul>}
          {dentro.length > 0 && (
            <>
              <button
                type="button"
                aria-expanded={aberto}
                aria-controls={idDentro}
                onClick={() => setAberto((v) => !v)}
                className={`${LINHA} ${visiveis.length > 0 ? 'border-t border-linha' : ''}`}
              >
                <Bola nome="check" alerta={false} />
                <span className="flex-1 font-medium">{T.dentro(dentro.length)}</span>{' '}
                <span className="text-sm font-semibold text-link">{aberto ? T.ocultar : T.mostrar}</span>
              </button>
              <ul id={idDentro} hidden={!aberto} className="border-t border-linha">
                {aberto && dentro.map(linha)}
              </ul>
            </>
          )}
        </div>
      )}
    </Secao>
  );
}
