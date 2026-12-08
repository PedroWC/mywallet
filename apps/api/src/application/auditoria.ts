export interface EventoAuditoria {
  readonly acao: string;
  readonly atorId: number | null;
  readonly alvoId?: number;
  readonly entidade?: string;
  readonly entidadeId?: number;
  readonly detalhe?: Readonly<Record<string, unknown>>;
  readonly ip?: string;
}

export interface Auditor {
  registrar(evento: EventoAuditoria): Promise<void>;
}
