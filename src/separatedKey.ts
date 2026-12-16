/** The non-printing NUL separator used by {@link separatedKey} and {@link separatedKeyParts}. */
export const KEY_SEPARATOR = '\u0000';

/**
 * Build one composite map/set key from schema name parts (resources, actions, fields, paths).
 * Nullish parts normalize to `''`. Intended for schema identifiers — arbitrary row data that may
 * contain NUL bytes should be JSON-encoded before joining.
 */
export const separatedKey = (...parts: readonly (string | undefined | null)[]): string => {
  let result = '';
  for (let i = 0; i < parts.length; i += 1) {
    if (i > 0) result += KEY_SEPARATOR;
    result += parts[i] ?? '';
  }
  return result;
};

/**
 * Split a key built by {@link separatedKey} back into its component parts.
 * Note: `separatedKey()`, `separatedKey('')`, and `separatedKey(undefined)` all produce `''`,
 * which splits to `['']`.
 */
export const separatedKeyParts = (key: string): string[] => key.split(KEY_SEPARATOR);
