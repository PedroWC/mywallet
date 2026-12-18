import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { fireEvent, render, screen } from '@testing-library/react';
import { ErroApi } from '../lib/api';
import { ErrorBoundary } from './ErrorBoundary';

function Quebrado({ mensagem }: { mensagem: string }): never {
  throw new Error(mensagem);
}

function QuebraComErroApi(): never {
  throw new ErroApi(500, 'ERRO_INTERNO', 'x', [], null, 'req-123');
}

describe('ErrorBoundary (M-14, CA-14)', () => {
  let erroDoConsole: ReturnType<typeof spyOn>;
  beforeEach(() => {
    // O React registra o erro capturado no console; o teste não precisa dele.
    erroDoConsole = spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => erroDoConsole.mockRestore());

  test('sem erro, só renderiza os filhos', () => {
    render(
      <ErrorBoundary>
        <p>conteúdo</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('conteúdo')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('CA-14: tela de falha em pt-BR, com foco no título e sem detalhe técnico', () => {
    render(
      <ErrorBoundary>
        <Quebrado mensagem="Cannot read properties of undefined (reading 'valor') R$ 1.234,56" />
      </ErrorBoundary>,
    );
    const alerta = screen.getByRole('alert');
    expect(alerta.textContent).toContain('Algo deu errado');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Algo deu errado' }));
    expect(screen.getByRole('button', { name: 'Recarregar' })).toBeTruthy();
    // Nada da mensagem técnica nem da pilha na tela (podem trazer dado do usuário).
    expect(document.body.textContent).not.toContain('Cannot read');
    expect(document.body.textContent).not.toContain('1.234,56');
    expect(document.body.textContent).not.toContain(' at ');
  });

  test('CA-14: o botão recarrega a página', () => {
    const recarregar = mock(() => {});
    render(
      <ErrorBoundary recarregar={recarregar}>
        <Quebrado mensagem="x" />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  test('avisa aoCapturar uma vez, com o erro', () => {
    const aoCapturar = mock((_e: Error) => {});
    render(
      <ErrorBoundary aoCapturar={aoCapturar}>
        <Quebrado mensagem="falha de render" />
      </ErrorBoundary>,
    );
    expect(aoCapturar).toHaveBeenCalledTimes(1);
    expect(aoCapturar.mock.calls[0]?.[0].message).toBe('falha de render');
  });

  test('erro da API 5xx com request_id mostra o código para o usuário informar', () => {
    render(
      <ErrorBoundary>
        <QuebraComErroApi />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Código: req-123')).toBeTruthy();
  });

  test('aoCapturar que lança não derruba a tela de falha', () => {
    render(
      <ErrorBoundary
        aoCapturar={() => {
          throw new Error('o reporte falhou');
        }}
      >
        <Quebrado mensagem="x" />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
