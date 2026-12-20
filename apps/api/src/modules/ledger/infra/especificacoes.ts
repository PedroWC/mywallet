import type { Parametro } from '../../../infra/postgres/linhas';
import type { Competencia } from '../../../shared-kernel';
import type { FiltroLancamentos } from '../domain/filtro';
import type { OrigemLancamento, TipoLancamento } from '../domain/lancamento';

/** Registra um valor e devolve o marcador posicional dele (`$1`, `$2`...). */
export type Marcar = (valor: Parametro) => string;

/** Fragmento SQL (alias `l` = lancamento) que registra os próprios parâmetros. */
export type Especificacao = (p: Marcar) => string;

export const porUsuario =
  (id: number): Especificacao =>
  (p) =>
    `l.usuario_id = ${p(id)}`;

export const porCompetencia =
  (c: Competencia): Especificacao =>
  (p) =>
    `l.competencia = to_date(${p(c.primeiroDia())}, 'YYYY-MM-DD')`;

export const porData =
  (data: string): Especificacao =>
  (p) =>
    `l.data_lancamento = to_date(${p(data)}, 'YYYY-MM-DD')`;

export const porMeio =
  (id: number): Especificacao =>
  (p) =>
    `l.meio_pagamento_id = ${p(id)}`;

export const porResponsavel =
  (id: number): Especificacao =>
  (p) =>
    `l.responsavel_id = ${p(id)}`;

export const porCategoria =
  (id: number): Especificacao =>
  (p) =>
    `l.categoria_id = ${p(id)}`;

/** RN-LAN-06: só despesa e estorno precisam de categoria; receita e aporte nunca a têm (RN-LAN-12). */
export const semCategoria = (): Especificacao => () =>
  "l.categoria_id IS NULL AND l.tipo IN ('DESPESA', 'ESTORNO')";

export const porTipo =
  (t: TipoLancamento): Especificacao =>
  (p) =>
    `l.tipo = ${p(t)}`;

/** Escapa `%`, `_` e `\` para uso em `LIKE ... ESCAPE '\'`. */
export const escaparLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export const porTexto =
  (normalizado: string): Especificacao =>
  (p) =>
    `l.estabelecimento_normalizado LIKE '%' || ${p(escaparLike(normalizado))}::text || '%' ESCAPE '\\'`;

export const porConferido =
  (b: boolean): Especificacao =>
  (p) =>
    `l.conferido = ${p(b)}`;

export const porOrigem =
  (o: OrigemLancamento): Especificacao =>
  (p) =>
    `l.origem = ${p(o)}`;

/** #8: filtra por etiqueta; a etiqueta alheia não casa ninguém porque o vínculo repete `usuario_id`. */
export const porEtiqueta =
  (id: number): Especificacao =>
  (p) =>
    `EXISTS (SELECT 1 FROM lancamento_etiqueta le WHERE le.lancamento_id = l.id AND le.usuario_id = l.usuario_id AND le.etiqueta_id = ${p(id)})`;

/** Junta com `AND`. */
export const e =
  (...specs: Especificacao[]): Especificacao =>
  (p) =>
    specs.map((s) => s(p)).join(' AND ');

/** Gera o SQL e a lista de parâmetros, na ordem dos marcadores. */
export function compilar(spec: Especificacao): { sql: string; params: Parametro[] } {
  const params: Parametro[] = [];
  const sql = spec((valor) => `$${params.push(valor)}`);
  return { sql, params };
}

export function deFiltro(usuarioId: number, f: FiltroLancamentos): Especificacao {
  const s: Especificacao[] = [porUsuario(usuarioId)];
  if (f.competencia) s.push(porCompetencia(f.competencia));
  if (f.data) s.push(porData(f.data));
  if (f.meioId !== undefined) s.push(porMeio(f.meioId));
  if (f.responsavelId !== undefined) s.push(porResponsavel(f.responsavelId));
  if (f.categoriaId !== undefined) s.push(porCategoria(f.categoriaId));
  if (f.semCategoria) s.push(semCategoria());
  if (f.tipo) s.push(porTipo(f.tipo));
  if (f.texto) s.push(porTexto(f.texto));
  if (f.conferido !== undefined) s.push(porConferido(f.conferido));
  if (f.origem) s.push(porOrigem(f.origem));
  if (f.etiquetaId !== undefined) s.push(porEtiqueta(f.etiquetaId));
  return e(...s);
}
