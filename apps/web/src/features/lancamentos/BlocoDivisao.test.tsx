import { describe, expect, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { BlocoDivisao, erroDaDivisao } from './BlocoDivisao';

const resp = [
  { id: 1, nome: 'Eu' },
  { id: 2, nome: 'Ana' },
];

describe('T2-O3 #10 divisão no formulário', () => {
  test('CA-D15 erroDaDivisao: soma, mínimo e principal', () => {
    expect(erroDaDivisao([], 1000, 1)).toBeNull();
    expect(erroDaDivisao([{ responsavelId: 1, valor: 1000 }], 1000, 1)).toContain('pelo menos dois');
    expect(
      erroDaDivisao(
        [
          { responsavelId: 2, valor: 500 },
          { responsavelId: 3, valor: 500 },
        ],
        1000,
        1,
      ),
    ).toContain('principal');
    expect(
      erroDaDivisao(
        [
          { responsavelId: 1, valor: 600 },
          { responsavelId: 2, valor: 500 },
        ],
        1000,
        1,
      ),
    ).toContain('soma');
    expect(
      erroDaDivisao(
        [
          { responsavelId: 1, valor: 500 },
          { responsavelId: 2, valor: 500 },
        ],
        1000,
        1,
      ),
    ).toBeNull();
  });

  test('CA-D15 marcar o segundo responsável divide em partes iguais, principal fica com o resto', () => {
    let recebido: { responsavelId: number; valor: number }[] = [];
    render(
      <BlocoDivisao
        total={1001}
        principalId={1}
        responsaveis={resp}
        partes={[{ responsavelId: 1, valor: 1001 }]}
        onChange={(p) => {
          recebido = p;
        }}
      />,
    );
    fireEvent.click(screen.getByLabelText('Ana'));
    expect(recebido).toEqual([
      { responsavelId: 1, valor: 501 },
      { responsavelId: 2, valor: 500 },
    ]);
  });
});
