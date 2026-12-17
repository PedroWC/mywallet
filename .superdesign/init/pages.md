# Pages — árvores de dependência (apps/web/src)

Todas as páginas protegidas renderizam dentro de `app/layout/AppShell.tsx` → `app/layout/BarraInferior.tsx` → `components/Icone.tsx`. `lib/textos.ts` (637 linhas, só strings) é importado por quase todas; passe só o bloco relevante.

## /mes (Tela inicial, S-04)
Entry: `features/mes/PaginaMes.tsx`
Dependencies:
- `components/Aviso.tsx`
  - `components/Icone.tsx`
- `components/Avisos.tsx`
- `components/classes.ts`
- `components/EstadoConsulta.tsx`
- `components/Icone.tsx`
- `features/fixos/GerarFixos.tsx`
  - `components/Aviso.tsx`, `components/classes.ts`, `components/EstadoConsulta.tsx`
- `features/mes/CartaoSaldo.tsx`
- `features/mes/ComparacaoMesAnterior.tsx`
  - `features/mes/mes-vazio.ts`
- `features/mes/CartaoReserva.tsx`
- `features/mes/BarrasOrcamento.tsx`
- `features/mes/ListaTotais.tsx`
- `lib/textos.ts` (bloco `mes`, linhas 342-370; `orcamento`, 371-380)
- `styles.css`

## /lancamentos (S-06)
Entry: `features/lancamentos/PaginaLancamentos.tsx`
Dependencies:
- `components/Aviso.tsx`, `components/classes.ts`, `components/Icone.tsx`
- `features/lancamentos/BarraEdicaoEmLote.tsx`
- `features/lancamentos/FiltrosLancamentos.tsx`
- `features/lancamentos/ItemLancamento.tsx`
  - `features/lancamentos/ConfirmarExclusao.tsx`

## Folha Novo lançamento (S-05)
Entry: `features/lancamentos/FolhaLancamento.tsx`
Dependencies:
- `components/Aviso.tsx`, `components/Avisos.tsx`, `components/classes.ts`, `components/Icone.tsx`
- `features/lancamentos/FormLancamento.tsx` (781 linhas)
  - `features/lancamentos/TecladoValor.tsx`, `features/lancamentos/ChipsSugestao.tsx`
- `features/faturas/FormCriarDoItem.tsx`

## /faturas (S-10)
Entry: `features/faturas/PaginaFaturas.tsx`
Dependencies:
- `components/classes.ts`, `components/EstadoConsulta.tsx`
- `features/faturas/rotulos.ts`

## /faturas/:id (S-12)
Entry: `features/faturas/PaginaConferencia.tsx`
Dependencies:
- `components/Aviso.tsx`, `components/classes.ts`, `components/EstadoConsulta.tsx`
- `features/faturas/ResumoConferencia.tsx`
- `features/faturas/ItemConferencia.tsx`
- `features/faturas/NaoApareceu.tsx`
- `features/faturas/FecharFatura.tsx`
- `features/faturas/ExcluirFatura.tsx`
- `features/faturas/rotulos.ts`

## /mais (S-14)
Entry: `features/mais/PaginaMais.tsx`
Dependencies:
- `components/classes.ts`, `components/Icone.tsx`

## /mais/reserva (S-17)
Entry: `features/reserva/PaginaReserva.tsx`
Dependencies:
- `components/classes.ts`, `components/EstadoConsulta.tsx`, `components/Icone.tsx`
- `features/reserva/FormMetaReserva.tsx`

## /entrar (S-01)
Entry: `features/auth/PaginaEntrar.tsx`
Dependencies:
- `components/Aviso.tsx`, `components/CampoTexto.tsx`, `components/classes.ts`
