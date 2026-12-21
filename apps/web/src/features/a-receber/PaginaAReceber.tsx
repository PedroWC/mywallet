import type { SaldoResponsavelDto } from '@extrato/shared';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { type TomValor, Valor } from '../../components/Valor';
import { textos } from '../../lib/textos';
import { useAReceber } from './api';

const T = textos.aReceber;

/** Saldo a receber em verde; o que o usuário deve, em alerta. O texto da situação acompanha a cor. */
export const tomDoSaldo = (s: Pick<SaldoResponsavelDto, 'situacao'>): TomValor =>
  s.situacao === 'DEVE_A_VOCE' ? 'ok' : s.situacao === 'VOCE_DEVE' ? 'alerta' : 'neutro';

export function situacaoTexto(s: Pick<SaldoResponsavelDto, 'situacao' | 'responsavel'>): string {
  if (s.situacao === 'DEVE_A_VOCE') return T.deveAVoce(s.responsavel.nome);
  if (s.situacao === 'VOCE_DEVE') return T.voceDeve(s.responsavel.nome);
  return `${s.responsavel.nome} · ${T.quitado}`;
}

/** S-15: saldos por responsável (HU-23 #1, #4). O total em destaque vem antes da lista (T2-O5 CA-M02). */
export function PaginaAReceber() {
  const consulta = useAReceber();
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais" rotuloVoltar={textos.paginas.mais} />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio }}>
        <p className="flex flex-col gap-1 rounded-2xl bg-superficie p-4">
          <span className="text-sm text-texto-2">{T.total}</span>
          <Valor centavos={consulta.data?.totalAReceber ?? 0} tamanho="grande" />
        </p>
        <GrupoDeLista>
          {(consulta.data?.itens ?? []).map((s) => (
            <LinhaDeLista
              key={s.responsavel.id}
              para={`/mais/a-receber/${s.responsavel.id}`}
              inicial={s.responsavel.nome.slice(0, 1).toUpperCase()}
              titulo={`${situacaoTexto(s)}${s.responsavel.ativo ? '' : ` ${T.inativo}`}`}
              direita={<Valor centavos={Math.abs(s.saldo)} tom={tomDoSaldo(s)} />}
            />
          ))}
        </GrupoDeLista>
      </EstadoConsulta>
    </section>
  );
}
