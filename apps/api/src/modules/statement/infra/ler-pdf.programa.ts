import { lerEntrada, responder } from '../../../infra/isolado/filho';
import { ExtratorUnpdf } from './extrator-unpdf';

/** Programa do `ExtratorIsolado`. */
const { dados, bytes } = await lerEntrada();
const { senha } = dados as { senha?: string };
const r = await new ExtratorUnpdf().extrair(bytes, senha);
await responder(r.ok ? r : { ok: false, code: r.erro.code });
