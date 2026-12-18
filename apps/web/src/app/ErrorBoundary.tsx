import { Component, type ErrorInfo, type ReactNode } from 'react';
import { codigoDoErro } from '../lib/erros';
import { TelaDeFalha } from './TelaDeFalha';

interface Props {
  children: ReactNode;
  /** Chamado uma vez por erro capturado (liga o reporte ao servidor, M-14). Se lançar, é ignorado. */
  aoCapturar?: (erro: Error, info: ErrorInfo) => void;
  /** Injetável nos testes; o padrão recarrega a página. */
  recarregar?: () => void;
}

interface Estado {
  erro: Error | null;
}

/** Só classe de componente captura erro de renderização no React 18 (não há equivalente em função). */
export class ErrorBoundary extends Component<Props, Estado> {
  override state: Estado = { erro: null };

  static getDerivedStateFromError(erro: unknown): Estado {
    return { erro: erro instanceof Error ? erro : new Error('erro desconhecido') };
  }

  override componentDidCatch(erro: Error, info: ErrorInfo): void {
    try {
      this.props.aoCapturar?.(erro, info);
    } catch {
      // O reporte nunca pode derrubar a tela de falha.
    }
  }

  override render(): ReactNode {
    const { erro } = this.state;
    if (erro === null) return this.props.children;
    return (
      <TelaDeFalha
        codigo={codigoDoErro(erro)}
        onRecarregar={this.props.recarregar ?? (() => window.location.reload())}
      />
    );
  }
}
