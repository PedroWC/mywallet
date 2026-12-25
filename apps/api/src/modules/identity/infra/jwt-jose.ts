import { jwtVerify, SignJWT } from 'jose';
import type { Relogio } from '../../../shared-kernel/relogio';
import type { EmissorDeAccessToken } from '../domain/portas';
import type { Papel } from '../domain/usuario';

export const ACCESS_TOKEN_TTL_S = 900;

const PAPEIS: Record<Papel, true> = { ADMIN: true, SUPORTE: true, FINANCEIRO: true, USER: true };
const SUB_CANONICO = /^[1-9]\d*$/;

export class EmissorJwt implements EmissorDeAccessToken {
  private readonly chave: Uint8Array;

  constructor(
    segredo: string,
    private readonly relogio: Relogio,
  ) {
    this.chave = new TextEncoder().encode(segredo);
  }

  async emitir(d: { usuarioId: number; papel: Papel }): Promise<{ token: string; expiraEm: Date }> {
    const agora = Math.floor(this.relogio.agora().getTime() / 1000);
    const exp = agora + ACCESS_TOKEN_TTL_S;
    const token = await new SignJWT({ papel: d.papel })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(d.usuarioId))
      .setJti(crypto.randomUUID())
      .setIssuedAt(agora)
      .setExpirationTime(exp)
      .sign(this.chave);
    return { token, expiraEm: new Date(exp * 1000) };
  }

  async verificar(
    token: string,
  ): Promise<{ usuarioId: number; papel: Papel; jti: string; emitidoEm: Date } | null> {
    try {
      const { payload } = await jwtVerify(token, this.chave, {
        algorithms: ['HS256'],
        currentDate: this.relogio.agora(),
        requiredClaims: ['exp', 'sub', 'jti', 'iat'],
      });
      const sub = payload.sub ?? '';
      const usuarioId = Number(sub);
      const papel = payload.papel;
      if (
        !SUB_CANONICO.test(sub) ||
        !Number.isSafeInteger(usuarioId) ||
        typeof papel !== 'string' ||
        !Object.hasOwn(PAPEIS, papel) ||
        typeof payload.jti !== 'string' ||
        typeof payload.iat !== 'number'
      ) {
        return null;
      }
      return { usuarioId, papel: papel as Papel, jti: payload.jti, emitidoEm: new Date(payload.iat * 1000) };
    } catch {
      return null;
    }
  }
}
