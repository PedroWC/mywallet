import { join } from 'node:path';
import { type LimitesDoIsolado, rodarIsolado } from '../../../infra/isolado/processo-isolado';
import { falha, ok, type Result } from '../../../shared-kernel';
import {
  type ExtratorTextoPdf,
  pdfComSenha,
  pdfGrandeDemais,
  pdfInvalido,
  senhaPdfIncorreta,
} from '../domain';

const PROGRAMA = join(import.meta.dir, 'ler-pdf.programa.ts');
/** O que o programa responde; é código nosso, do mesmo deploy. */
type Resposta = { ok: true; valor: string } | { ok: false; code: string };

const ERROS: Record<string, () => ReturnType<typeof pdfInvalido>> = {
  PDF_COM_SENHA: pdfComSenha,
  SENHA_PDF_INCORRETA: senhaPdfIncorreta,
  PDF_MUITO_GRANDE: pdfGrandeDemais,
};

/** RNF-08: `ExtratorUnpdf` num processo à parte, com prazo e teto de memória que valem mesmo com a CPU presa. */
export class ExtratorIsolado implements ExtratorTextoPdf {
  constructor(private readonly limites: LimitesDoIsolado = {}) {}

  async extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>> {
    const r = await rodarIsolado(PROGRAMA, { dados: { senha }, bytes }, this.limites);
    if (!r.ok) return falha(r.motivo === 'PRAZO' ? pdfInvalido() : pdfGrandeDemais());
    const saida = r.saida as Resposta;
    return saida.ok ? ok(saida.valor) : falha((ERROS[saida.code] ?? pdfInvalido)());
  }
}
