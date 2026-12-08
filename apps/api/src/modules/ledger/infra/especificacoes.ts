import type { Competencia } from '../../../shared-kernel';
import type { FiltroLancamentos } from '../domain/filtro';
import type { TipoLancamento } from '../domain/lancamento';

/** Fragmento SQL (alias `l` = lancamento) com seus binds nomeados. */
export interface Especificacao {
  sql: string;
  binds: Record<string, unknown>;
}

export const porUsuario = (id: number): Especificacao => ({
  sql: 'l.usuario_id = :usuarioId',
  binds: { usuarioId: id },
});

export const porCompetencia = (c: Competencia): Especificacao => ({
  sql: "l.competencia = TO_DATE(:comp, 'YYYY-MM-DD')",
  binds: { comp: c.primeiroDia() },
});

export const porMeio = (id: number): Especificacao => ({
  sql: 'l.meio_pagamento_id = :meioId',
  binds: { meioId: id },
});

export const porResponsavel = (id: number): Especificacao => ({
  sql: 'l.responsavel_id = :responsavelId',
  binds: { responsavelId: id },
});

export const porCategoria = (id: number): Especificacao => ({
  sql: 'l.categoria_id = :categoriaId',
  binds: { categoriaId: id },
});

export const semCategoria = (): Especificacao => ({ sql: 'l.categoria_id IS NULL', binds: {} });

export const porTipo = (t: TipoLancamento): Especificacao => ({
  sql: 'l.tipo = :tipo',
  binds: { tipo: t },
});

/** Escapa `%`, `_` e `\` para uso em `LIKE ... ESCAPE '\'`. */
export const escaparLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export const porTexto = (normalizado: string): Especificacao => ({
  sql: "l.estabelecimento_normalizado LIKE '%' || :texto || '%' ESCAPE '\\'",
  binds: { texto: escaparLike(normalizado) },
});

export const porConferido = (b: boolean): Especificacao => ({
  sql: 'l.conferido = :conferido',
  binds: { conferido: b ? 1 : 0 },
});

/** Junta com `AND`; renomeia binds repetidos para que os nomes sejam únicos. */
export function e(...specs: Especificacao[]): Especificacao {
  const binds: Record<string, unknown> = {};
  const partes: string[] = [];
  for (const s of specs) {
    let sql = s.sql;
    for (const [nome, valor] of Object.entries(s.binds)) {
      let novo = nome;
      for (let i = 2; novo in binds; i++) novo = `${nome}_${i}`;
      if (novo !== nome) sql = sql.replace(new RegExp(`:${nome}(?![A-Za-z0-9_])`, 'g'), `:${novo}`);
      binds[novo] = valor;
    }
    partes.push(sql);
  }
  return { sql: partes.join(' AND '), binds };
}

export function deFiltro(usuarioId: number, f: FiltroLancamentos): Especificacao {
  const s: Especificacao[] = [porUsuario(usuarioId)];
  if (f.competencia) s.push(porCompetencia(f.competencia));
  if (f.meioId !== undefined) s.push(porMeio(f.meioId));
  if (f.responsavelId !== undefined) s.push(porResponsavel(f.responsavelId));
  if (f.categoriaId !== undefined) s.push(porCategoria(f.categoriaId));
  if (f.semCategoria) s.push(semCategoria());
  if (f.tipo) s.push(porTipo(f.tipo));
  if (f.texto) s.push(porTexto(f.texto));
  if (f.conferido !== undefined) s.push(porConferido(f.conferido));
  return e(...s);
}
