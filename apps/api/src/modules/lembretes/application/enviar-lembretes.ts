import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { MailSender } from '../../../application/mail';
import {
  adicionarDias,
  Competencia,
  type DataCivil,
  dataNoFuso,
  ok,
  type Relogio,
} from '../../../shared-kernel';
import type { ContaComLembrete, PortasDeLembrete } from '../domain/portas';
import { textoDoLembrete } from '../domain/texto';
import {
  ANTECEDENCIA_DIAS,
  DIAS_ATE_A_IMPORTADA,
  DIAS_DE_USO,
  dataDaFatura,
  datasEntre,
  dentroDoHorario,
  naJanela,
  type Vencimento,
} from '../domain/vencimentos';

const POR_LOTE = 50;
/** Falha em sequência é servidor de e-mail ou banco fora: parar poupa o aviso das contas que faltam. */
const FALHAS_SEGUIDAS = 3;

/** Só ids, contagens e nome do erro (RN-LEM-07). */
type Log = {
  info(o: Record<string, unknown>, mensagem: string): void;
  warn(o: Record<string, unknown>, mensagem: string): void;
};

const nomeDoErro = (erro: unknown) => (erro instanceof Error ? erro.name : 'desconhecido');

/** Lembretes de vencimento por e-mail (RN-LEM-01 a 07). Pode rodar em mais de uma instância. */
export class EnviarLembretes<Cx> {
  constructor(
    private readonly uow: UnidadeDeTrabalho<Cx>,
    private readonly portas: PortasDeLembrete<Cx>,
    private readonly mail: MailSender,
    private readonly relogio: Relogio,
    private readonly appUrl: string,
    private readonly log: Log,
  ) {}

  async rodar(): Promise<void> {
    // Sem SMTP não registra nada: o aviso ainda pode sair quando ele voltar.
    if (!this.mail.disponivel) return;
    let ultimo = 0;
    let falhas = 0;
    for (;;) {
      const contas = await this.tx((cx) => this.portas.contas(cx, ultimo, POR_LOTE));
      for (const conta of contas) {
        ultimo = conta.usuarioId;
        try {
          if (await this.avisar(conta)) falhas = 0;
        } catch (erro) {
          this.log.warn(
            { usuario_id: conta.usuarioId, erro: nomeDoErro(erro) },
            'falha no lembrete da conta',
          );
          if (++falhas === FALHAS_SEGUIDAS) {
            this.log.warn({ falhas }, 'rodada de lembretes interrompida por falhas seguidas');
            return;
          }
        }
      }
      if (contas.length < POR_LOTE) return;
    }
  }

  /** Registra e confirma antes de enviar: no máximo um aviso, e nenhuma conexão presa no envio. Diz se enviou. */
  private async avisar(conta: ContaComLembrete): Promise<boolean> {
    const agora = this.relogio.agora();
    if (!dentroDoHorario(agora, conta.fuso)) return false;
    const hoje = dataNoFuso(agora, conta.fuso);
    const { usuarioId } = conta;
    const envio = await this.tx(async (cx) => {
      const devidos = [
        ...(conta.faturas ? await this.faturas(cx, usuarioId, hoje) : []),
        ...(conta.fixos ? await this.fixos(cx, usuarioId, hoje) : []),
      ];
      if (devidos.length === 0) return null;
      const para = await this.portas.emailDaConta(cx, usuarioId);
      if (para === null) return null;
      return { para, itens: await this.portas.registrar(cx, usuarioId, devidos, agora) };
    });
    if (!envio || envio.itens.length === 0) return false;
    await this.mail.enviar({
      para: envio.para,
      ...textoDoLembrete(envio.itens, this.appUrl),
      tipo: 'AVISO',
      usuarioId,
    });
    this.log.info({ usuario_id: usuarioId, quantidade: envio.itens.length }, 'lembrete enviado');
    return true;
  }

  /** RN-LEM-02. A data da fatura importada pode vir antes ou depois da do calendário. */
  private async faturas(cx: Cx, usuarioId: number, hoje: DataCivil): Promise<Vencimento[]> {
    const cartoes = await this.portas.cartoes(cx, usuarioId);
    if (cartoes.length === 0) return [];
    const usados = await this.portas.cartoesUsadosDesde(cx, usuarioId, adicionarDias(hoje, -DIAS_DE_USO));
    const de = adicionarDias(hoje, -DIAS_ATE_A_IMPORTADA);
    const ate = adicionarDias(hoje, ANTECEDENCIA_DIAS + DIAS_ATE_A_IMPORTADA);
    const importados = await this.portas.vencimentosImportados(
      cx,
      usuarioId,
      adicionarDias(de, -DIAS_ATE_A_IMPORTADA),
      adicionarDias(ate, DIAS_ATE_A_IMPORTADA),
    );
    return cartoes
      .filter((c) => usados.has(c.id))
      .flatMap((c) => {
        const doCartao = importados.filter((i) => i.meioId === c.id).map((i) => i.venceEm);
        return datasEntre(c.diaVencimento, de, ate).map((referenteA) => ({
          tipo: 'FATURA' as const,
          referenciaId: c.id,
          nome: c.nome,
          referenteA,
          venceEm: dataDaFatura(referenteA, doCartao),
        }));
      })
      .filter((v) => naJanela(v.venceEm, hoje));
  }

  /** RN-LEM-03: vigente no mês do vencimento. */
  private async fixos(cx: Cx, usuarioId: number, hoje: DataCivil): Promise<Vencimento[]> {
    const fixos = await this.portas.fixos(cx, usuarioId);
    return fixos.flatMap((f) =>
      datasEntre(f.diaMes, hoje, adicionarDias(hoje, ANTECEDENCIA_DIAS))
        .filter((data) => {
          const c = Competencia.daData(data);
          return f.inicio.compare(c) <= 0 && (f.fim === null || f.fim.compare(c) >= 0);
        })
        .map((data) => ({
          tipo: 'FIXO' as const,
          referenciaId: f.id,
          nome: f.nome,
          referenteA: data,
          venceEm: data,
        })),
    );
  }

  private async tx<T>(fn: (cx: Cx) => Promise<T>): Promise<T> {
    const r = await this.uow.executar<T, never>(async (cx) => ok(await fn(cx)));
    return (r as { valor: T }).valor;
  }
}
