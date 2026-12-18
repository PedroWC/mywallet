import type { CorpoLancamento } from '../../features/lancamentos/api';
import { classificar } from './classificar';
import type { ArmazemFila, ItemFila } from './tipos';

export const LIMITE_ITENS = 50;
/** A `Idempotency-Key` vale 30 dias; avisar antes de o reenvio deixar de ser seguro. */
export const AVISO_DIAS = 25;
const DIA_MS = 86_400_000;

/** Espera crescente entre tentativas: 2 s, 4 s, 8 s… com teto de 60 s. */
export const esperaMs = (tentativas: number): number => Math.min(2000 * 2 ** tentativas, 60_000);

export type ResultadoEnfileirar =
  | { ok: true; item: ItemFila }
  | { ok: false; motivo: 'CHEIA' | 'INDISPONIVEL' };

export interface ResumoEnvio {
  enviados: number;
  repetir: number;
  atencao: number;
  pausadoPorSessao: boolean;
}

export interface Fila {
  enfileirar(corpo: CorpoLancamento, chave?: string): Promise<ResultadoEnfileirar>;
  listar(): Promise<ItemFila[]>;
  enviarPendentes(): Promise<ResumoEnvio>;
  /** Volta o item a PENDENTE mantendo a chave; quem chama dispara o envio. */
  reenviar(id: string, ajustes?: { corpo?: CorpoLancamento; confirmarDuplicidade?: boolean }): Promise<void>;
  descartar(id: string): Promise<void>;
  apagarTudo(): Promise<void>;
  idosos(): Promise<ItemFila[]>;
}

interface Dependencias {
  armazem: ArmazemFila;
  usuarioId: string;
  enviar(corpo: CorpoLancamento, chave: string): Promise<void>;
  agora(): Date;
  novoId(): string;
  novaChave(): string;
  /** Falso quando a sessão deixou de ser deste usuário: a rodada para antes de enviar com o token de outro. */
  ativo?(): boolean;
}

export function criarFila(d: Dependencias): Fila {
  const { armazem, usuarioId } = d;

  async function enfileirar(corpo: CorpoLancamento, chave?: string): Promise<ResultadoEnfileirar> {
    try {
      if (!(await armazem.disponivel())) return { ok: false, motivo: 'INDISPONIVEL' };
      if ((await armazem.listar(usuarioId)).length >= LIMITE_ITENS) return { ok: false, motivo: 'CHEIA' };
      const item: ItemFila = {
        id: d.novoId(),
        usuarioId,
        chave: chave ?? d.novaChave(),
        corpo,
        criadoEm: d.agora().toISOString(),
        estado: 'PENDENTE',
        motivo: null,
        tentativas: 0,
        proximaTentativaEm: null,
      };
      await armazem.adicionar(item);
      return { ok: true, item };
    } catch {
      // Cota cheia ou banco bloqueado: nada foi guardado, então a folha não pode dizer que foi.
      return { ok: false, motivo: 'INDISPONIVEL' };
    }
  }

  async function enviarPendentes(): Promise<ResumoEnvio> {
    const resumo: ResumoEnvio = { enviados: 0, repetir: 0, atencao: 0, pausadoPorSessao: false };
    if (!(await armazem.disponivel())) return resumo;
    const agora = d.agora();
    for (const original of await armazem.listar(usuarioId)) {
      // ENVIANDO sobrou de um fechamento no meio do envio; reenviar é seguro pela idempotência.
      let item = original.estado === 'ENVIANDO' ? { ...original, estado: 'PENDENTE' as const } : original;
      if (d.ativo && !d.ativo()) return resumo;
      if (item.estado !== 'PENDENTE') continue;
      // Item em espera bloqueia os seguintes: a ordem de criação é preservada (CA-02, CA-09).
      if (item.proximaTentativaEm !== null && Date.parse(item.proximaTentativaEm) > agora.getTime()) {
        return resumo;
      }
      item = { ...item, estado: 'ENVIANDO' };
      await armazem.atualizar(item);
      try {
        await d.enviar(item.corpo, item.chave);
        await armazem.remover(item.id);
        resumo.enviados++;
      } catch (e) {
        const efeito = classificar(e);
        if (efeito.tipo === 'PAUSAR_SESSAO') {
          await armazem.atualizar({ ...item, estado: 'PENDENTE' });
          resumo.pausadoPorSessao = true;
          return resumo;
        }
        if (efeito.tipo === 'ATENCAO') {
          await armazem.atualizar({
            ...item,
            estado: 'ATENCAO',
            motivo: efeito.motivo,
            duplicidade: efeito.duplicidade,
          });
          resumo.atencao++;
          continue;
        }
        await armazem.atualizar({
          ...item,
          estado: 'PENDENTE',
          tentativas: item.tentativas + 1,
          proximaTentativaEm: new Date(agora.getTime() + esperaMs(item.tentativas)).toISOString(),
        });
        resumo.repetir++;
        // Rede ou servidor fora do ar: os próximos itens falhariam igual; mantém a ordem e tenta depois.
        return resumo;
      }
    }
    return resumo;
  }

  return {
    enfileirar,
    listar: () => armazem.listar(usuarioId),
    enviarPendentes,
    async reenviar(id, ajustes = {}) {
      const item = (await armazem.listar(usuarioId)).find((i) => i.id === id);
      if (!item) return;
      const base = ajustes.corpo ?? item.corpo;
      await armazem.atualizar({
        ...item,
        corpo: ajustes.confirmarDuplicidade ? { ...base, confirmarDuplicidade: true } : base,
        estado: 'PENDENTE',
        motivo: null,
        duplicidade: false,
        proximaTentativaEm: null,
      });
    },
    async descartar(id) {
      const item = (await armazem.listar(usuarioId)).find((i) => i.id === id);
      if (item) await armazem.remover(id);
    },
    apagarTudo: () => armazem.apagarDoUsuario(usuarioId),
    async idosos() {
      const limite = d.agora().getTime() - AVISO_DIAS * DIA_MS;
      return (await armazem.listar(usuarioId)).filter((i) => Date.parse(i.criadoEm) < limite);
    },
  };
}
