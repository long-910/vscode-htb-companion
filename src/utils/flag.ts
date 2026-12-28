/**
 * Machine user/root flags are 32 hex characters (the contents of user.txt / root.txt).
 * Challenge-style flags use the HTB{...} format; accept both so nothing valid is rejected.
 */
const MACHINE_FLAG = /^[0-9a-f]{32}$/i;
const WRAPPED_FLAG = /^HTB\{[^\s{}]+\}$/;

export function normalizeFlag(input: string): string {
  return input.replace(/\s+/g, '');
}

export function validateFlag(input: string): string | null {
  const flag = normalizeFlag(input);
  if (flag.length === 0) {
    return 'Paste the contents of user.txt or root.txt.';
  }
  if (MACHINE_FLAG.test(flag) || WRAPPED_FLAG.test(flag)) {
    return null;
  }
  return 'A machine flag is 32 hex characters (e.g. the contents of user.txt).';
}
