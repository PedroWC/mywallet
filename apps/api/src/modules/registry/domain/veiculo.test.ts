import { describe, expect, test } from 'bun:test';
import { validarVeiculo } from './veiculo';

// Funcionalidade 8, F1 (RN-VEI-01): veículo é cadastro do usuário.
describe('validarVeiculo', () => {
  test('apara o nome e mantém o combustível padrão', () => {
    const r = validarVeiculo({ nome: ' Civic ', combustivelPadrao: 'ETANOL' });
    expect(r.ok && r.valor).toEqual({ nome: 'Civic', combustivelPadrao: 'ETANOL' });
  });
  test('nome vazio falha com NOME_INVALIDO', () => {
    const r = validarVeiculo({ nome: '  ', combustivelPadrao: 'GASOLINA' });
    expect(!r.ok && r.erro.code).toBe('NOME_INVALIDO');
  });
  test('nome com mais de 80 caracteres falha', () => {
    const r = validarVeiculo({ nome: 'a'.repeat(81), combustivelPadrao: 'GASOLINA' });
    expect(!r.ok && r.erro.code).toBe('NOME_INVALIDO');
  });
});
