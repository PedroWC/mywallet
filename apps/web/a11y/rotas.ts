export type RotaAuditada = {
  /** Como em `rotas.tsx`; os `:parâmetros` são trocados por ids da conta povoada. */
  caminho: string;
  sessao: 'NENHUMA' | 'ADMIN';
};

const sem = (caminho: string): RotaAuditada => ({ caminho, sessao: 'NENHUMA' });
const com = (caminho: string): RotaAuditada => ({ caminho, sessao: 'ADMIN' });

/** Tudo o que `bun run a11y` abre. `rotas.test.ts` falha se uma rota nova ficar de fora. */
export const ROTAS_AUDITADAS: readonly RotaAuditada[] = [
  sem('entrar'),
  sem('esqueci-senha'),
  sem('redefinir-senha/:token'),
  sem('convite/:token'),
  sem('cadastro'),
  sem('confirmar-cadastro/:token'),
  sem('planos'),
  sem('termos'),
  sem('privacidade'),
  com('mes'),
  com('lancamentos'),
  com('lancamentos/pendentes'),
  com('lancamentos/:id'),
  com('faturas'),
  com('faturas/importar'),
  com('faturas/:id'),
  com('faturas/:id/itens/:itemId'),
  com('mais'),
  com('mais/cadastros'),
  com('mais/plano'),
  com('mais/etiquetas'),
  com('mais/fixos'),
  com('mais/parcelas'),
  com('mais/a-receber'),
  com('mais/a-receber/:responsavelId'),
  com('mais/reserva'),
  com('mais/veiculo'),
  com('mais/anual'),
  com('mais/configuracoes'),
  com('mais/configuracoes/preferencias'),
  com('mais/configuracoes/meus-dados'),
  com('mais/configuracoes/senha'),
  com('mais/configuracoes/sessoes'),
  com('mais/configuracoes/agentes'),
  com('mais/configuracoes/importar'),
  com('mais/admin'),
  com('mais/admin/usuarios'),
  com('mais/admin/convites'),
  com('mais/admin/cadastro'),
  com('mais/admin/planos'),
  com('mais/admin/cobranca'),
  com('mais/admin/auditoria'),
  com('mais/admin/metricas'),
];
