import { readFileSync } from 'node:fs';
import type { TextoLegal, TextosLegais } from '../domain/cadastro';

const PASTA = new URL('../../../../../../docs/legal/', import.meta.url);

/** A versão vigente é a linha `Versão: …` do próprio arquivo: mudar o texto e a versão é um só passo. */
export function interpretar(bruto: string, controlador: string, contato: string): TextoLegal {
  const versao = bruto.match(/^Versão: (\S{1,20})$/m)?.[1];
  if (!versao) throw new Error('Texto legal sem a linha "Versão: ..."');
  return {
    versao,
    texto: bruto.replaceAll('{{CONTROLADOR}}', () => controlador).replaceAll('{{CONTATO}}', () => contato),
  };
}

/** A5: textos de `docs/legal`. Sem controlador ou contato no ambiente não há termo vigente. */
export function carregarTextosLegais(controlador?: string, contato?: string): TextosLegais {
  if (!controlador || !contato) return null;
  const ler = (arquivo: string) =>
    interpretar(readFileSync(new URL(arquivo, PASTA), 'utf8'), controlador, contato);
  return { TERMOS: ler('termos-de-uso.md'), PRIVACIDADE: ler('politica-de-privacidade.md') };
}
