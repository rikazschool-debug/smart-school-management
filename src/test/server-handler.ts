/** Tests mock createServerFn to expose its raw handler, rather than its network fetcher signature. */
export function mockedServerHandler<F extends (...args: never[]) => unknown>(
  fn: F,
): (input: unknown) => ReturnType<F> {
  return fn as unknown as (input: unknown) => ReturnType<F>;
}
