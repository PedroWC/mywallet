export interface OnboardingFinanceiro<Cx> {
  garantir(cx: Cx, usuarioId: number, nomeUsuario: string): Promise<{ criado: boolean }>;
}
