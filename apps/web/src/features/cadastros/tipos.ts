export interface PropsForm<T> {
  /** `null`: novo cadastro. */
  item: T | null;
  aoConcluir(): void;
  /** O cadastro foi criado, mas falta uma etapa: a folha segue aberta, agora na edição dele. */
  aoCriarIncompleto(item: T): void;
  /** `id` do `<form>`: o botão Salvar fica no rodapé da folha, fora do formulário (atributo `form`). */
  idForm: string;
  /** Avisa a folha de que o envio começou ou terminou (desabilita o Salvar). */
  aoPendente?(pendente: boolean): void;
}
