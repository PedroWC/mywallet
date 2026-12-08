import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { deFiltro, e, porCompetencia, porTexto, porUsuario } from './especificacoes';

describe('especificações de filtro (RF-LAN-05)', () => {
  test('e() junta com AND, escapa % _ \\ no texto e usa binds de nomes distintos', () => {
    const s = e(porUsuario(1), porTexto('50%_off'));
    expect(s.sql).toContain(' AND ');
    expect(s.sql).toContain("ESCAPE '\\'");
    const nomes = Object.keys(s.binds);
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(Object.values(s.binds)).toContain('50\\%\\_off');
    expect(Object.values(s.binds)).toContain(1);
  });

  test('duas especificações iguais não colidem nos binds', () => {
    const c = Competencia.de(2026, 12);
    const s = e(porCompetencia(c), porCompetencia(c));
    expect(Object.keys(s.binds)).toHaveLength(2);
  });

  test('deFiltro com filtro vazio só filtra usuario_id', () => {
    const s = deFiltro(1, {});
    expect(s.sql).toBe('l.usuario_id = :usuarioId');
    expect(Object.keys(s.binds)).toEqual(['usuarioId']);
  });
});
