export interface PropsForm<T> {
  /** `null`: novo cadastro. */
  item: T | null;
  aoConcluir(): void;
}
