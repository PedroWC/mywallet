import { describe, expect, mock, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { ProvedorAvisos, useAvisos } from './Avisos';
import { CampoArquivo } from './CampoArquivo';
import { Interruptor } from './Interruptor';
import { Segmentado } from './Segmentado';
import { SeletorDeMes } from './SeletorDeMes';
import { SeletorDeOpcoes } from './SeletorDeOpcoes';

const OPCOES = [
  { id: 'credito', rotulo: 'Crédito' },
  { id: 'debito', rotulo: 'Débito' },
  { id: 'pix', rotulo: 'Pix' },
] as const;

function Opcoes({
  inicial = 'credito',
  aoMudar = () => {},
}: {
  inicial?: string;
  aoMudar?(id: string): void;
}) {
  const [v, setV] = useState(inicial);
  return (
    <SeletorDeOpcoes
      rotulo="Tipo do meio"
      opcoes={[...OPCOES]}
      valor={v}
      onChange={(id) => {
        setV(id);
        aoMudar(id);
      }}
    />
  );
}

describe('SeletorDeOpcoes', () => {
  test('T2-O5 CA-B06: radiogroup com aria-checked, setas, Home e End movem a seleção e o foco', () => {
    const aoMudar = mock((_: string) => {});
    render(<Opcoes aoMudar={aoMudar} />);
    const grupo = screen.getByRole('radiogroup', { name: 'Tipo do meio' });
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    fireEvent.keyDown(radios[0] as HTMLElement, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Débito' }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Débito' }));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect(screen.getByRole('radio', { name: 'Pix' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Crédito' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    expect(aoMudar.mock.calls.map((c) => c[0])).toEqual(['debito', 'pix', 'credito', 'credito']);
    expect(grupo).toBeTruthy();
    cleanup();
  });

  test('T2-O5 CA-B06: cada opção tem alvo de pelo menos 44 px e o clique seleciona', () => {
    render(<Opcoes />);
    const pix = screen.getByRole('radio', { name: 'Pix' });
    expect(pix.className).toContain('min-h-11');
    fireEvent.click(pix);
    expect(pix.getAttribute('aria-checked')).toBe('true');
    cleanup();
  });
});

describe('Interruptor', () => {
  test('T2-O5 CA-B07: role=switch alterna aria-checked e chama onChange uma vez por acionamento', () => {
    const aoMudar = mock((_: boolean) => {});
    function Harness() {
      const [m, setM] = useState(false);
      return (
        <Interruptor
          rotulo="Combustível"
          descricao="Habilita o registro de abastecimentos"
          marcado={m}
          onChange={(v) => {
            setM(v);
            aoMudar(v);
          }}
        />
      );
    }
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: /Combustível/ });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.className).toContain('min-h-11');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(aoMudar.mock.calls.map((c) => c[0])).toEqual([true, false]);
    expect(screen.getByText('Habilita o registro de abastecimentos')).toBeTruthy();
    cleanup();
  });
});

describe('SeletorDeMes', () => {
  function Mes({ inicial, min, max }: { inicial: string; min?: string; max?: string }) {
    const [v, setV] = useState(inicial);
    return (
      <>
        <SeletorDeMes
          rotulo="Mês da fatura"
          valor={v}
          onChange={setV}
          {...(min ? { min } : {})}
          {...(max ? { max } : {})}
        />
        <output data-testid="valor">{v}</output>
      </>
    );
  }

  test('T2-O5 CA-B10: mostra o mês em pt-BR e vira o ano de dezembro para janeiro e de volta', () => {
    render(<Mes inicial="2026-12" />);
    expect(screen.getByText('dezembro de 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(screen.getByTestId('valor').textContent).toBe('2027-01');
    expect(screen.getByText('janeiro de 2027')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(screen.getByTestId('valor').textContent).toBe('2026-12');
    cleanup();
  });

  test('T2-O5 CA-B10: respeita os limites mínimo e máximo', () => {
    render(<Mes inicial="2026-12" min="2026-12" max="2026-12" />);
    expect((screen.getByRole('button', { name: 'Mês anterior' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Próximo mês' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
  });
});

describe('CampoArquivo', () => {
  const arquivo = (nome: string, tipo: string, bytes: number) =>
    new File([new Uint8Array(bytes)], nome, { type: tipo });

  test('T2-O5 CA-B11: ao escolher um PDF mostra nome e tamanho e entrega o arquivo', () => {
    const aoEscolher = mock((_: File | null) => {});
    render(<CampoArquivo rotulo="Arquivo PDF" accept=".pdf,application/pdf" onArquivo={aoEscolher} />);
    const input = screen.getByLabelText('Arquivo PDF', { selector: 'input' }) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [arquivo('fatura.pdf', 'application/pdf', 2048)] } });
    expect(aoEscolher.mock.calls[0]?.[0]?.name).toBe('fatura.pdf');
    expect(screen.getByText(/fatura\.pdf/)).toBeTruthy();
    expect(screen.getByText(/2 KB/)).toBeTruthy();
    cleanup();
  });

  test('T2-O5 CA-B11: arquivo de tipo não aceito mostra erro ligado ao campo e não é entregue', () => {
    const aoEscolher = mock((_: File | null) => {});
    render(<CampoArquivo rotulo="Arquivo PDF" accept=".pdf,application/pdf" onArquivo={aoEscolher} />);
    const input = screen.getByLabelText('Arquivo PDF', { selector: 'input' }) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [arquivo('foto.png', 'image/png', 10)] } });
    expect(aoEscolher.mock.calls[0]?.[0]).toBeNull();
    const erro = screen.getByRole('alert');
    expect(erro.textContent).toContain('PDF');
    expect(input.getAttribute('aria-describedby')).toContain(erro.id);
    cleanup();
  });
});

describe('Avisos com ação', () => {
  function Harness({ aoClicar, duracaoMs }: { aoClicar(): void; duracaoMs?: number }) {
    const { anunciar } = useAvisos();
    return (
      <button
        type="button"
        onClick={() =>
          anunciar('Meio inativado.', {
            acao: { rotulo: 'Desfazer', aoClicar },
            ...(duracaoMs ? { duracaoMs } : {}),
          })
        }
      >
        disparar
      </button>
    );
  }

  test('T2-O5 CA-B08: o aviso mostra "Desfazer"; clicar chama a ação uma vez e fecha o aviso', () => {
    const aoClicar = mock(() => {});
    render(
      <ProvedorAvisos>
        <Harness aoClicar={aoClicar} />
      </ProvedorAvisos>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'disparar' }));
    const regiao = screen.getByRole('status');
    expect(regiao.textContent).toContain('Meio inativado.');
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(aoClicar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    cleanup();
  });

  test('T2-O5 CA-B08: o aviso com ação some sozinho depois da duração', async () => {
    render(
      <ProvedorAvisos>
        <Harness aoClicar={() => {}} duracaoMs={40} />
      </ProvedorAvisos>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'disparar' }));
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull());
    cleanup();
  });

  test('aviso simples continua igual: texto sem botão', () => {
    function Simples() {
      const { anunciar } = useAvisos();
      return (
        <button type="button" onClick={() => anunciar('Salvo.')}>
          ok
        </button>
      );
    }
    render(
      <ProvedorAvisos>
        <Simples />
      </ProvedorAvisos>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    expect(screen.getByRole('status').textContent).toContain('Salvo.');
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    cleanup();
  });
});

describe('Segmentado com ícone', () => {
  test('T2-O5 UX-02: opção com ícone desenha o ícone acima do rótulo e segue como tab', () => {
    render(
      <Segmentado
        rotulo="Cadastros"
        opcoes={[
          { id: 'meios', rotulo: 'Meios', icone: 'cartao' },
          { id: 'categorias', rotulo: 'Categorias', icone: 'etiqueta' },
        ]}
        valor="meios"
        onChange={() => {}}
        idPainel="p"
      />,
    );
    const aba = screen.getByRole('tab', { name: 'Meios' });
    expect(aba.querySelector('svg')).toBeTruthy();
    expect(aba.className).toContain('flex-col');
    cleanup();
  });
});
