/** Returns the `code` of the error thrown synchronously by fn, or undefined if nothing was thrown. */
export function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}
