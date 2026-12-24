import { describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CHAVE_MODO_DISCRETO, ProvedorModoDiscreto } from '../lib/modo-discreto';
import { ProvedorTema } from '../lib/tema';
import { CabecalhoSubpagina } from './CabecalhoSubpagina';
import { CampoTexto } from './CampoTexto';
import { CLASSE_CAMPO } from './classes';
import { GrupoDeLista, LinhaDeLista } from './LinhaDeLista';

describe('CabecalhoSubpagina', () => {
  test('T2-O5 CA-B09: "‹ destino" e "Ocultar valores" na mesma linha, com um único h1', () => {
    localStorage.removeItem(CHAVE_MODO_DISCRETO);
    render(
      <MemoryRouter>
        <ProvedorTema>
          <ProvedorModoDiscreto>
            <CabecalhoSubpagina titulo="Cadastros" voltarPara="/mais" rotuloVoltar="Mais" />
          </ProvedorModoDiscreto>
        </ProvedorTema>
      </MemoryRouter>,
    );
    const voltar = screen.getByRole('link', { name: 'Voltar para Mais' });
    expect(voltar.getAttribute('href')).toBe('/mais');
    const ocultar = screen.getByRole('button', { name: /Ocultar valores/ });
    // A mesma linha: o botão do tema e o do modo discreto ficam juntos, à direita do link de voltar.
    expect(voltar.parentElement?.contains(ocultar)).toBe(true);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Cadastros');
    cleanup();
  });
});

describe('LinhaDeLista e GrupoDeLista', () => {
  test('T2-O5 UX-02: linha com onClick é botão, tem alvo ≥ 44 px e mostra título, subtítulo e direita', () => {
    const aoClicar = mock(() => {});
    render(
      <GrupoDeLista titulo="Cartões de crédito">
        <LinhaDeLista
          titulo="Nubank"
          subtitulo="Fecha dia 10 · vence dia 17"
          direita="Ativo"
          onClick={aoClicar}
        />
      </GrupoDeLista>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Cartões de crédito' })).toBeTruthy();
    const lista = screen.getByRole('list');
    const linha = within(lista).getByRole('button', { name: /Nubank/ });
    expect(linha.className).toContain('min-h-[3.25rem]');
    expect(linha.textContent).toContain('Fecha dia 10 · vence dia 17');
    expect(linha.textContent).toContain('Ativo');
    fireEvent.click(linha);
    expect(aoClicar).toHaveBeenCalledTimes(1);
    cleanup();
  });

  test('T2-O5 UX-02: linha com `para` é link', () => {
    render(
      <MemoryRouter>
        <GrupoDeLista>
          <LinhaDeLista titulo="Fixos" para="/mais/fixos" />
        </GrupoDeLista>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Fixos' }).getAttribute('href')).toBe('/mais/fixos');
    cleanup();
  });

  test('Auditoria (WCAG 2.5.3): o prefixo acessível soma ao texto visível, sem escondê-lo do leitor de tela', () => {
    render(
      <GrupoDeLista>
        <LinhaDeLista titulo="Aluguel" subtitulo="Dia 5" onClick={() => {}} prefixoAcessivel="Ações de" />
      </GrupoDeLista>,
    );
    expect(screen.getByRole('button', { name: /^Ações de Aluguel\s*Dia 5$/ })).toBeTruthy();
    cleanup();
  });
});

describe('Raios dos campos', () => {
  test('T2-O5 CA-B09 (consistência): CampoTexto usa o mesmo raio de CLASSE_CAMPO', () => {
    render(<CampoTexto rotulo="Nome" />);
    const raio = CLASSE_CAMPO.split(' ').find((c) => c.startsWith('rounded-')) as string;
    expect(screen.getByLabelText('Nome').className).toContain(raio);
    cleanup();
  });
});
