import { lerEntrada, responder } from '../../../infra/isolado/filho';
import { LeitorExcelJs } from './leitor-exceljs';

/** Programa do `LeitorIsolado`. */
const { bytes } = await lerEntrada();
const r = await new LeitorExcelJs().ler(bytes);
await responder(r.ok ? r : { ok: false, code: r.erro.code });
