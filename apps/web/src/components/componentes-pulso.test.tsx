import { describe, expect, mock, test } from 'bun:test';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ErroApi } from '../lib/api';
import { CalendarioMes, type DiaCalendario } from './CalendarioMes';
import { EstadoConsulta } from './EstadoConsulta';
import { Secao } from './Secao';
import { Segmentado } from './Segmentado';
import { TanqueDeDias } from './TanqueDeDias';
import { Valor } from './Valor';

describe('Valor (design Pulso)', () => {
  test('Valor: negativo usa U+2212', () => {
    const { container } = render(<Valor centavos={-12606} />);
    expect(container.textContent).toBe('−R$ 126,06');
  });

  test('Valor: sinal em positivo', () => {
    const { container } = render(<Valor centavos={12606} sinal />);
    expect(container.textContent).toBe('+R$ 126,06');
  });
});

describe('TanqueDeDias (RN-MES-07)', () => {
  test('TanqueDeDias: um segmento por dia, decorativo', () => {
    const { container } = render(<TanqueDeDias dias={15} />);
    const raiz = container.firstElementChild as HTMLElement;
    expect(raiz.getAttribute('aria-hidden')).toBe('true');
    expect(raiz.children).toHaveLength(15);
  });
});

describe('CalendarioMes (RN-MES-08)', () => {
  test('CalendarioMes: dezembro de 2026 começa na terça', () => {
    const dias: DiaCalendario[] = Array.from({ length: 31 }, (_, i) => ({
      dia: i + 1,
      situacao: i + 1 > 17 ? 'futuro' : 'dentro',
      descricao: `descricao do dia ${i + 1}`,
    }));
    render(<CalendarioMes ano={2026} mes={12} dias={dias} hoje={17} rotulo="Calendário de dezembro" />);
    const lista = screen.getByRole('list', { name: 'Calendário de dezembro' });
    const itens = [...lista.children] as HTMLElement[];
    expect(
      itens.slice(0, 2).every((li) => li.getAttribute('aria-hidden') === 'true' && li.textContent === ''),
    ).toBe(true);
    expect(itens).toHaveLength(2 + 31);
    expect(itens[2]?.textContent).toContain('descricao do dia 1');
    expect(itens[18]?.getAttribute('aria-current')).toBe('date');
    expect(itens[18]?.textContent).toContain('17');
    expect(within(itens[3] as HTMLElement).getByText('descricao do dia 2')).toBeTruthy();
  });
});

describe('Segmentado (foco de revisão 5)', () => {
  const opcoes = [
    { id: 'primeira', rotulo: 'Primeira' },
    { id: 'segunda', rotulo: 'Segunda' },
  ];
  function renderizar(onChange = mock((_id: string) => {})) {
    render(
      <Segmentado rotulo="Visões" opcoes={opcoes} valor="primeira" onChange={onChange} idPainel="painel" />,
    );
    return onChange;
  }

  test('só a aba ativa fica na ordem de tabulação', () => {
    renderizar();
    const [a, b] = screen.getAllByRole('tab');
    expect(a?.getAttribute('tabindex')).toBe('0');
    expect(b?.getAttribute('tabindex')).toBe('-1');
    expect(a?.getAttribute('aria-selected')).toBe('true');
    expect(a?.getAttribute('aria-controls')).toBe('painel');
  });

  test('ArrowRight troca e foca a seguinte; End e Home vão às pontas', () => {
    const onChange = renderizar();
    const [a, b] = screen.getAllByRole('tab') as [HTMLElement, HTMLElement];
    fireEvent.keyDown(a as HTMLElement, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('segunda');
    expect(document.activeElement).toBe(b);
    fireEvent.keyDown(a as HTMLElement, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('segunda');
    expect(document.activeElement).toBe(b);
    fireEvent.keyDown(b as HTMLElement, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('primeira');
    expect(document.activeElement).toBe(a);
  });
});

describe('Secao', () => {
  test('Secao: h2 rotula a seção', () => {
    render(
      <Secao titulo="Calendário do mês" id="t-cal">
        <p>conteudo</p>
      </Secao>,
    );
    expect(screen.getByRole('region', { name: 'Calendário do mês' })).toBeTruthy();
  });
});

describe('EstadoConsulta', () => {
  test('EstadoConsulta: esqueleto personalizado no carregamento', () => {
    render(
      <EstadoConsulta
        consulta={{
          isPending: true,
          isError: false,
          data: undefined,
          refetch: (async () => undefined) as never,
        }}
        vazio={{ mensagem: 'vazio' }}
        esqueleto={<div data-testid="esq" />}
      >
        <p>ok</p>
      </EstadoConsulta>,
    );
    expect(screen.getByTestId('esq')).toBeTruthy();
  });

  const comErro = (error?: unknown) => (
    <EstadoConsulta
      consulta={{
        isPending: false,
        isError: true,
        error: error as never,
        data: undefined,
        refetch: (async () => undefined) as never,
      }}
      vazio={{ mensagem: 'vazio' }}
    >
      <p>ok</p>
    </EstadoConsulta>
  );

  test('CA-22: erro 5xx mostra o código em texto e mantém "Tentar de novo"', () => {
    render(comErro(new ErroApi(500, 'ERRO_INTERNO', 'x', [], null, 'abc-123')));
    expect(screen.getByText(/Código: abc-123/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });

  test('CA-22: sem erro detalhado, só a mensagem genérica (comportamento anterior)', () => {
    render(comErro());
    expect(screen.getByText('Algo deu errado.')).toBeTruthy();
    expect(screen.queryByText(/Código:/)).toBeNull();
  });
});
