import type { SaldoResponsavelDto } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { EstadoConsulta } from '../../components/EstadoConsulta';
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

/** S-15: saldos por responsável (HU-23 #1, #4). */
export function PaginaAReceber() {
  const consulta = useAReceber();
  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio }}>
        <ul className="divide-y divide-linha">
          {(consulta.data?.itens ?? []).map((s) => (
            <li key={s.responsavel.id}>
              <Link
                to={`/mais/a-receber/${s.responsavel.id}`}
                className="flex min-h-11 items-center justify-between gap-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span>
                  {situacaoTexto(s)}
                  {!s.responsavel.ativo && ` ${T.inativo}`}
                </span>
                <Valor centavos={Math.abs(s.saldo)} tom={tomDoSaldo(s)} />
              </Link>
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-3 py-2 font-semibold">
          <span>{T.total}</span>
          <Valor centavos={consulta.data?.totalAReceber ?? 0} tamanho="grande" />
        </p>
      </EstadoConsulta>
    </section>
  );
}
