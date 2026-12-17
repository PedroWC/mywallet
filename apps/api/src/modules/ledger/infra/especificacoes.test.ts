import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { compilar, deFiltro, e, porCompetencia, porTexto, porUsuario } from './especificacoes';

describe('especificações de filtro (RF-LAN-05)', () => {
  test('e() junta com AND, escapa % _ \\ no texto e numera os parâmetros na ordem', () => {
    const s = compilar(e(porUsuario(1), porTexto('50%_off')));
    expect(s.sql).toContain('l.usuario_id = $1 AND ');
    expect(s.sql).toContain('$2');
    expect(s.sql).toContain("ESCAPE '\\'");
    expect(s.params).toEqual([1, '50\\%\\_off']);
  });

  test('duas especificações iguais recebem marcadores distintos', () => {
    const c = Competencia.de(2026, 12);
    const s = compilar(e(porCompetencia(c), porCompetencia(c)));
    expect(s.sql).toContain('$1');
    expect(s.sql).toContain('$2');
    expect(s.params).toHaveLength(2);
  });

  test('deFiltro com filtro vazio só filtra usuario_id', () => {
    const s = compilar(deFiltro(1, {}));
    expect(s.sql).toBe('l.usuario_id = $1');
    expect(s.params).toEqual([1]);
  });
});
